import { CURRENCIES, invoiceItemAmount, invoiceItemsTotal, validLineDiscount } from '../../domain'
import type { DbClient, DbExecutor } from '../db'
import { nextCode, nowIsoUtc, uuidV7 } from '../ids'
import type { CatalogInput, CatalogRow, ProjectRow, StockEntry, TradeOrderInput, TradeOrderItem, TradeOrderRow } from '../types'
import { isDay, queryAll, queryOne, requireFound, softDeleteById } from './base'

const SCALE = 1_000
function stockUnits(quantity: number) {
  const scaled = Math.round(quantity * SCALE)
  if (!Number.isSafeInteger(scaled) || scaled / SCALE !== quantity) throw new Error('Enter a stock quantity with up to three decimal places.')
  return scaled
}

const stockEntries = `
  SELECT id, catalog_id, quantity_milli, adjustment_date AS day, reason AS label, NULL AS order_id
  FROM stock_adjustments WHERE deleted_at IS NULL
  UNION ALL
  SELECT o.id || ':' || line.key, json_extract(line.value, '$.catalog_id'),
    json_extract(line.value, '$.stock_milli') * CASE o.kind WHEN 'purchase' THEN 1 ELSE -1 END,
    o.completed_on, o.code, o.id
  FROM trade_orders o, json_each(o.items) line
  WHERE o.deleted_at IS NULL AND o.status = 'Completed' AND json_extract(line.value, '$.stock_milli') IS NOT NULL
`
const balance = (tx: DbExecutor, id: string) =>
  queryOne<{ quantity: number }>(tx, `SELECT COALESCE(SUM(quantity_milli),0) AS quantity FROM (${stockEntries}) WHERE catalog_id = ?`, [id])!.quantity

function catalogRows(tx: DbExecutor, id?: string) {
  return queryAll<CatalogRow>(tx, `SELECT c.*, CASE WHEN c.kind = 'goods' THEN COALESCE(stock.quantity,0) / 1000.0 END AS stock
    FROM catalog_items c LEFT JOIN (
      SELECT catalog_id, SUM(quantity_milli) AS quantity FROM (${stockEntries}) GROUP BY catalog_id
    ) stock ON stock.catalog_id = c.id
    WHERE c.deleted_at IS NULL ${id ? 'AND c.id = ?' : ''} ORDER BY c.name COLLATE NOCASE`, id ? [id] : [])
}

function catalogValues(input: CatalogInput) {
  const name = input.name.trim()
  if (!name) throw new Error('Enter a catalog item name.')
  if (input.kind !== 'goods' && input.kind !== 'service') throw new Error('Choose goods or service.')
  if (!['fixed', 'hourly'].includes(input.pricing) || (input.kind === 'goods' && input.pricing !== 'fixed')) throw new Error('Goods use a fixed rate per unit.')
  if (!CURRENCIES.includes(input.currency) || !Number.isSafeInteger(input.rate) || input.rate < 0) throw new Error('Enter a valid rate and currency.')
  const unit = input.pricing === 'hourly' ? 'hours' : input.unit.trim() || (input.kind === 'goods' ? 'units' : '')
  const minimum_stock = input.minimum_stock || input.minimum_stock === undefined ? input.minimum_stock : null
  if (minimum_stock != null && (input.kind !== 'goods' || stockUnits(minimum_stock) < 0)) throw new Error('Enter a positive minimum stock for goods.')
  return { ...input, name, unit, minimum_stock }
}

export function createCatalogRepository(db: DbClient) {
  const list = () => catalogRows(db)
  const getById = (id: string) => catalogRows(db, id)[0] ?? null

  async function save(input: CatalogInput, id?: string, opening = 0) {
    const item = catalogValues(input)
    const openingMilli = stockUnits(opening)
    if (openingMilli < 0 || (openingMilli && (id || item.kind !== 'goods'))) throw new Error('Opening stock must be a positive quantity for new goods.')
    return db.transaction(async tx => {
      const now = nowIsoUtc(), existing = id ? requireFound(catalogRows(tx, id)[0] ?? null, 'Catalog item', id) : null
      if (existing) {
        if (existing.kind !== item.kind || (item.kind === 'goods' && existing.unit !== item.unit)) throw new Error('The stock unit and item type are fixed after creation.')
        tx.execute('UPDATE catalog_items SET name=?, pricing=?, unit=?, currency=?, rate=?, minimum_stock=?, updated_at=? WHERE id=?',
          [item.name, item.pricing, item.unit, item.currency, item.rate, item.minimum_stock === undefined ? existing.minimum_stock ?? null : item.minimum_stock, now, existing.id])
        return catalogRows(tx, existing.id)[0]!
      }
      const key = uuidV7(), code = nextCode(tx, 'catalog_items', 'SKU-', 4)
      tx.execute('INSERT INTO catalog_items (id, code, name, kind, pricing, unit, currency, rate, minimum_stock, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [key, code, item.name, item.kind, item.pricing, item.unit, item.currency, item.rate, item.minimum_stock ?? null, now, now])
      if (openingMilli) tx.execute('INSERT INTO stock_adjustments VALUES (?, ?, ?, ?, ?, ?, ?, NULL)',
        [uuidV7(), key, openingMilli, now.slice(0, 10), 'Opening stock', now, now])
      return catalogRows(tx, key)[0]!
    })
  }

  async function adjust(id: string, quantity: number, day: string, reason: string) {
    const amount = stockUnits(quantity), memo = reason.trim()
    if (!amount || !isDay(day) || !memo) throw new Error('Enter a nonzero quantity, date and reason.')
    await db.transaction(async tx => {
      const item = requireFound(catalogRows(tx, id)[0] ?? null, 'Catalog item', id)
      if (item.kind !== 'goods') throw new Error('Only goods have stock.')
      const next = balance(tx, id) + amount
      if ((amount < 0 && next < 0) || !Number.isSafeInteger(next)) throw new Error('The adjustment would put stock outside its valid range.')
      const now = nowIsoUtc()
      tx.execute('INSERT INTO stock_adjustments VALUES (?, ?, ?, ?, ?, ?, ?, NULL)', [uuidV7(), id, amount, day, memo, now, now])
    })
  }

  const history = (id: string) => queryAll<StockEntry>(db,
    `SELECT id, day, quantity_milli / 1000.0 AS quantity, label, order_id FROM (${stockEntries}) WHERE catalog_id = ? ORDER BY day DESC, id DESC`, [id])

  async function archive(id: string) {
    return db.transaction(async tx => {
      if (balance(tx, id) !== 0 || queryOne(tx, `SELECT 1 FROM trade_orders o, json_each(o.items) line
          WHERE o.deleted_at IS NULL AND o.status IN ('Draft','Confirmed') AND json_extract(line.value, '$.catalog_id') = ? LIMIT 1`, [id])) {
        throw new Error('Archive this item after its stock is zero and its open orders are closed.')
      }
      return softDeleteById(tx, 'catalog_items', id)
    })
  }

  return { list, getById, save, adjust, history, archive }
}

type OrderDbRow = Omit<TradeOrderRow, 'items'> & { items: string }
const orderRow = (row: OrderDbRow): TradeOrderRow => ({ ...row, items: JSON.parse(row.items) as TradeOrderItem[] })
function orders(tx: DbExecutor, id?: string) {
  return queryAll<OrderDbRow>(tx, `SELECT * FROM trade_orders WHERE deleted_at IS NULL ${id ? 'AND id = ?' : ''} ORDER BY order_date DESC, code DESC`,
    id ? [id] : []).map(orderRow)
}

function orderValues(tx: DbExecutor, input: TradeOrderInput) {
  if (!isDay(input.order_date) || !CURRENCIES.includes(input.currency)) throw new Error('Choose an order date and currency.')
  if (input.kind !== 'sale' && input.kind !== 'purchase') throw new Error('Choose purchase or sale.')
  const customer = input.kind === 'sale' ? input.customer_id ?? null : null
  const supplier = input.kind === 'purchase' ? input.supplier?.trim() || null : null
  if (input.kind === 'sale' && (!customer || !queryOne(tx, 'SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL', [customer]))) throw new Error('Choose a customer.')
  if (input.kind === 'purchase' && !supplier) throw new Error('Enter a supplier.')
  const projectId = input.project_id || null
  if (projectId) {
    const project = requireFound(queryOne<ProjectRow>(tx, 'SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', [projectId]), 'Project', projectId)
    if (customer && project.customer_id !== customer) throw new Error('Choose a project for the selected customer.')
    if (customer && project.contract_currency && input.currency !== project.contract_currency) throw new Error('Use the project currency for this sales order.')
  }
  if (!input.items.length) throw new Error('Add an order item.')
  const catalog = new Map(catalogRows(tx).map(item => [item.id, item]))
  const items = input.items.map((item): TradeOrderItem => {
    const catalogItem = item.catalog_id ? requireFound(catalog.get(item.catalog_id) ?? null, 'Catalog item', item.catalog_id) : null
    const pricing = catalogItem?.kind === 'goods' ? 'fixed' : item.pricing
    const unit = catalogItem?.kind === 'goods' ? catalogItem.unit : pricing === 'hourly' ? 'hours' : item.unit.trim()
    const description = item.description.trim(), discount_pct = item.discount_pct
    if (!validLineDiscount(discount_pct)) throw new Error('Enter an item discount between 0% and 100%, with up to two decimal places.')
    if (!description || (pricing !== 'fixed' && pricing !== 'hourly') || !Number.isFinite(item.quantity) || item.quantity <= 0
      || !Number.isSafeInteger(item.rate) || item.rate < 0 || !Number.isSafeInteger(invoiceItemAmount(item))) throw new Error('Enter a description, positive quantity and valid rate for each item.')
    return { description, pricing, quantity: item.quantity, rate: item.rate, unit, catalog_id: catalogItem?.id ?? null,
      ...(discount_pct ? { discount_pct } : {}),
      stock_milli: catalogItem?.kind === 'goods' && item.track_stock !== false ? stockUnits(item.quantity) : null }
  })
  if (!Number.isSafeInteger(invoiceItemsTotal(items))) throw new Error('The order total is too large.')
  return [input.order_date, customer, supplier, projectId, input.currency, JSON.stringify(items), input.notes?.trim() || null] as const
}

export function verifySalesOrder(tx: DbExecutor, orderId: string, invoice: { id: string; customer_id: string; project_id: string | null; currency: string }) {
  const order = requireFound(orders(tx, orderId)[0] ?? null, 'Sales order', orderId)
  if (order.kind !== 'sale' || (order.status !== 'Confirmed' && order.status !== 'Completed')) throw new Error('Confirm the sales order before invoicing.')
  if (order.customer_id !== invoice.customer_id || order.currency !== invoice.currency || order.project_id !== invoice.project_id) throw new Error('Use the customer, currency and project from the sales order.')
  if (queryOne(tx, 'SELECT id FROM invoices WHERE sales_order_id = ? AND id != ? AND deleted_at IS NULL', [orderId, invoice.id])) throw new Error('The sales order already has an invoice.')
}

export function createTradeOrdersRepository(db: DbClient) {
  const list = () => orders(db)
  const getById = (id: string) => orders(db, id)[0] ?? null
  const getInvoice = (id: string) => queryOne<{ id: string; code: string }>(db, 'SELECT id, code FROM invoices WHERE sales_order_id = ? AND deleted_at IS NULL', [id])

  async function save(input: TradeOrderInput, id?: string) {
    return db.transaction(async tx => {
      const existing = id ? requireFound(orders(tx, id)[0] ?? null, 'Order', id) : null
      if (existing && (existing.status !== 'Draft' || existing.kind !== input.kind)) throw new Error('Only draft orders can be edited.')
      if (input.project_id && input.project_id !== existing?.project_id) throw new Error('Create orders for your business independently of projects.')
      const values = orderValues(tx, { ...input, project_id: existing?.project_id }), now = nowIsoUtc(), key = existing?.id ?? uuidV7()
      if (existing) tx.execute('UPDATE trade_orders SET order_date=?, customer_id=?, supplier=?, project_id=?, currency=?, items=?, notes=?, updated_at=? WHERE id=?',
        [...values, now, key])
      else tx.execute(`INSERT INTO trade_orders (id,code,kind,status,order_date,customer_id,supplier,project_id,currency,items,notes,created_at,updated_at)
        VALUES (?, ?, ?, 'Draft', ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [key, nextCode(tx, 'trade_orders', input.kind === 'sale' ? 'SO-' : 'PO-', 4), input.kind, ...values, now, now])
      return orders(tx, key)[0]!
    })
  }

  async function changeStatus(id: string, status: 'Confirmed' | 'Completed' | 'Cancelled', day?: string) {
    return db.transaction(async tx => {
      const order = requireFound(orders(tx, id)[0] ?? null, 'Order', id)
      if (order.status === status) return order
      if (status === 'Confirmed' && order.status !== 'Draft' || status === 'Completed' && order.status !== 'Confirmed'
        || status === 'Cancelled' && !['Draft', 'Confirmed'].includes(order.status)) throw new Error('This order cannot change to that status.')
      if (status === 'Cancelled' && queryOne(tx, 'SELECT id FROM invoices WHERE sales_order_id = ? AND deleted_at IS NULL', [id])) {
        throw new Error('Remove the linked invoice before cancelling this order.')
      }
      if (status === 'Cancelled' && queryOne(tx, 'SELECT id FROM vendor_bills WHERE purchase_order_id = ? AND deleted_at IS NULL', [id])) {
        throw new Error('Remove or resolve the linked vendor bills before cancelling this order.')
      }
      if (status === 'Completed') {
        if (!day || !isDay(day) || day < order.order_date) throw new Error('Choose a completion date on or after the order date.')
        const quantities = new Map<string, { amount: number; label: string }>()
        for (const item of order.items) {
          if (!item.catalog_id || item.stock_milli == null) continue
          const amount = (quantities.get(item.catalog_id)?.amount ?? 0) + item.stock_milli
          quantities.set(item.catalog_id, { amount, label: item.description })
        }
        for (const [item, { amount, label }] of quantities) {
          const next = balance(tx, item) + (order.kind === 'sale' ? -amount : amount)
          if (!Number.isSafeInteger(next) || (order.kind === 'sale' && next < 0)) throw new Error(`Check stock for ${label} before completing this order.`)
        }
      }
      tx.execute('UPDATE trade_orders SET status=?, completed_on=?, updated_at=? WHERE id=?',
        [status, status === 'Completed' ? day! : null, nowIsoUtc(), id])
      return orders(tx, id)[0]!
    })
  }
  return { list, getById, getInvoice, save, changeStatus }
}
