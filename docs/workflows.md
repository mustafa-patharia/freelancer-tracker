# SYMBI workflows

## 1. Set up your tools

![Business setup and modules](diagrams/module-map.png)

| Starting point | Recommended tools |
| --- | --- |
| Freelancer | Item Catalog, Projects, Quotations, Recurring Services & Time, and Expenses |
| Independent professional or solo service business | Customers, Item Catalog, Recurring Services & Time, and Expenses, with Projects available as an option |
| Supplier selling goods | Item Catalog, Inventory, Purchase Orders, Sales Orders, Vendor Bills, and Expenses |
| Business selling goods and services | Trading tools plus Recurring Services & Time, with project tools recommended for freelancers and contractors |
| Contractor selling services | The freelancer tools plus Vendor Bills |

What you sell can change the recommendation. Each switch is adjustable during onboarding and later in **Settings → Customization → Modules**. Customers, invoices, payments, and accounts are always available. Inventory uses the Item Catalog, and Quotations uses Projects. Hidden modules keep their records.

## 2. Sell goods or services

The catalog can hold reusable goods and services. Goods use a fixed price per unit. Services can use a fixed price or an hourly rate. An invoice can contain several projects and services for the same customer in one invoice currency, plus catalog or one-off items. Each selected project or service has its own invoice line. A service can be independent or linked to a project. The picker shows relevant services when you ask to add one.

![Project status transitions](diagrams/project-states.png)

![Quotation status transitions](diagrams/quotation-states.png)

These are the main project actions. Status can also be updated in the project form. An expired quotation is still stored as Sent. An eligible approval can be undone to Sent or Draft, depending on whether it was sent before approval. Approved additional work increases the project's agreed fee. A project line can bill the remaining balance or an explicitly agreed payment stage.

## 3. Buy, sell, and move stock

![Purchase order and sales order status transitions](diagrams/order-states.png)

- A **purchase order** records what you order from a supplier. Receiving it adds the tracked goods to stock.
- A **sales order** records what your customer orders. Fulfilling it deducts the tracked goods from stock.
- A **vendor bill** records the supplier’s invoice and how much you owe. It can be recorded on its own or linked to a confirmed or completed purchase order. One purchase order can have multiple bills.
- A **customer invoice** records what the customer owes. It can be created directly, from a project or quotation stage, or from a confirmed or completed sales order.

Open Sales Orders or Purchase Orders in Work to create an order. Confirmation alone does not move stock. Goods sold without inventory tracking have no stock movement. An order with a linked invoice or vendor bill cannot be cancelled while that linked record is active.

## 4. Collect and pay

![Customer invoice status transitions](diagrams/invoice-states.png)

![Customer payment status transitions](diagrams/payment-states.png)

A pending payment can be removed before it posts. When money comes in above the invoice balance, the app records the excess as an extra payment, with an optional description of what it is for. A paid invoice can also receive a separate extra payment. The invoice total stays the same. Correct a received payment with a reversal, which can reopen a partially or fully paid invoice. An accepted shortfall can also settle an invoice where available.

![Vendor bill status transitions](diagrams/vendor-bill-states.png)

Each bill payment posts against the bill and the selected account. Removing a mistaken bill payment recalculates the bill’s status and balance.

## 5. Review and protect records

- **Work** shows a tab for each enabled list of projects, services, sales orders or purchase orders. **Money** shows invoices, payments, expenses and vendor bills according to the active modules. **More** holds Customers and Catalog & Inventory.
- Use **Reports** and the ledger to review account activity. Amounts stay in their original currencies.
- Open **Settings → Data & Storage** for spreadsheet import, backup and restore, optional online sync, and reset. Device lock is under **Security**.

The editable Mermaid sources sit beside each PNG in [the diagrams folder](diagrams/).
