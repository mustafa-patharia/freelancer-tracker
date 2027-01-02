import { useCallback, useMemo, useState } from 'react';
import { PillTabs, PillTrack } from '../../components/SelectionPills';
import { router } from 'expo-router';
import { Button, PressableFeedback, Separator, Tabs, useThemeColor } from 'heroui-native';
import { Alert, Card, ListGroup } from '../../components/surfaces';
import { RowAmount } from '../../components/RowEnd';
import { Section } from '../../components/Section';
import { View, useWindowDimensions } from 'react-native';
import { Text } from '../../components/Text';
import { SvgXml } from 'react-native-svg';
import { BarChart } from 'react-native-gifted-charts';
import { TabPage } from '../../components/TabPage';
import { MODULES_KEY, readModulesOff } from '../../lib/modules';
import { openList } from '../../lib/open-list';
import { AmountsToggle } from '../../components/AmountsToggle';
import { AccountCards } from '../../components/AccountCards';
import { CardButton } from '../../components/CardButton';
import { IconCircle } from '../../components/IconCircle';
import { useCSSVariable } from 'uniwind';
import { LimeButton } from '../../components/LimeButton';
import { accountLook, accountName } from '../../lib/accounts';
import { icons } from '../../lib/icons';
import { bankLedger, calculateInvoice, calculateMonthlyReport, calculatePortfolio, calculateProject, calculateService, currenciesIn, financialOverview, remainingIn } from '../../../../src/domain';
import { dashboardAccounts, DASHBOARD_ACCOUNT_ORDER_KEY } from '../../../../src/data/dashboardAccounts';
import { attentionItems, bankMonthInsights, buildChartSeries, CHART_PERIODS, monthComparison, onTrackStreak, previousMonth, shortMonthLabel, type ChartPeriod } from '../../../../src/domain/home';
import { readMoneyJournal } from '../../../../src/data/repositories/moneyJournal';
import { listCashExpenses } from '../../../../src/data/repositories/cashExpenses';
import { listLegacyOpeningBalances } from '../../../../src/data/repositories/settings';
import { useAppData } from '../../lib/app-data';
import { useBackgroundVersion } from '../../lib/live';
import { today } from '../../lib/form';
import { BankInsights, WorkInsights } from '../../components/HomeInsights';
import { useMoney } from '../../lib/privacy';

/** Orange is money waiting for you, violet is work waiting for you. */
const attentionLook = {
  payment:{icon:'payment',tone:'orange'},invoice:{icon:'invoice',tone:'orange'},bill:{icon:'expense',tone:'orange'},
  project:{icon:'project',tone:'violet'},service:{icon:'work',tone:'violet'},
} as const;

export default function HomeScreen(){
  const formatMoney = useMoney();
  const {db,repos}=useAppData();
  const [incomeColor,expenseColor,foreground,muted]=useThemeColor(['success','warning','foreground','muted']),edge=String(useCSSVariable('--color-mark-edge'));
  const revision=useBackgroundVersion();
  const day=today(),month=day.slice(0,7);
  // Read again when something is saved, not on every chart tap or bank swipe.
  const data=useMemo(()=>{
    const allBanks=repos.bankAccounts.list(),dashboardOrder=repos.settings.get(DASHBOARD_ACCOUNT_ORDER_KEY);
    const banks=dashboardAccounts(allBanks,dashboardOrder);
    const payments=repos.payments.list(),expenses=listCashExpenses(db),transfers=repos.bankTransfers.list(),invoices=repos.invoices.list();
    const projects=repos.projects.list(),services=repos.services.list(),logs=repos.serviceTimeLogs.list(),projectExpenses=repos.expenseItems.list();
    const paidByBill=new Map<string,number>();
    for(const payment of repos.payables.listPayments())paidByBill.set(payment.bill_id,(paidByBill.get(payment.bill_id)??0)+payment.amount);
    const bills=repos.payables.list().map(bill=>({...bill,outstanding:bill.amount-(paidByBill.get(bill.id)??0)}));
    const off=readModulesOff(repos.settings.get(MODULES_KEY)),attention=attentionItems({today:day,payments,invoices,projects:off.includes('projects')?[]:projects,services:off.includes('services')?[]:services,logs,bills:off.includes('bills')?[]:bills});
    const overview=financialOverview(readMoneyJournal(db));
    for(const b of allBanks)if(!overview.some(row=>row.currency===b.currency))overview.push({currency:b.currency,cash:0,receivable:0,payable:0,customerCredit:0});
    const billedServices=services.map(service=>({id:service.id,currency:service.currency,amount:calculateService(service,logs).amount}));
    const invoiceCalcs=invoices.map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,billedServices)}));
    const portfolio=calculatePortfolio([],off.includes('projects')?[]:projects.map(project=>({project,calculation:calculateProject(project,invoiceCalcs,payments)}))).totals;
    const firstName=repos.settings.get('name')?.trim().split(/\s+/)[0];
    const earliest=[...payments.flatMap(p=>p.date_received?[p.date_received.slice(0,7)]:[]),...expenses.map(e=>e.month),previousMonth(month)].sort()[0];
    const paid=invoiceCalcs.filter(({calculation})=>calculation.status==='PAID').length;
    const work={active:projects.filter(p=>p.status==='In Progress').length,completed:projects.filter(p=>p.status==='Completed').length,pipeline:projects.filter(p=>p.status==='Quotation Sent'||p.status==='In Discussion').length,paid,open:invoices.length-paid,loggedHours:logs.filter(l=>l.work_date.slice(0,7)===month).reduce((sum,l)=>sum+l.hours,0),reservedHours:services.filter(s=>s.service_month===month).reduce((sum,s)=>sum+(s.hours_reserved??0),0),unbilledServices:services.filter(s=>!invoices.some(i=>i.service_ids.includes(s.id))).length};
    const cards=banks.map(account=>({
      account,look:accountLook(account,allBanks),balance:bankLedger(account,payments,expenses,transfers).balance,
      received:payments.filter(p=>p.bank_account_id===account.id&&p.status==='Received'&&p.date_received?.slice(0,7)===month).reduce((sum,p)=>sum+p.amount,0),
      collect:invoiceCalcs.filter(({invoice,calculation})=>invoice.pay_to_bank_id===account.id&&calculation.status!=='PAID').reduce((sum,{invoice})=>sum+(remainingIn(invoice,payments,account.currency)??0),0),
    }));
    return {cards,allBanks,banks,dashboardOrder,payments,expenses,transfers,invoices,attention,overview,portfolio,firstName,projectExpenses,work,legacy:listLegacyOpeningBalances(db),firstMonth:repos.settings.get('first_month_tracked')||earliest,revision};
  },[db,repos,revision,day,month]);
  const {cards,allBanks,banks,dashboardOrder,payments,expenses,attention,overview,portfolio,firstName,legacy,firstMonth,work}=data;
  const {width}=useWindowDimensions();
  const pageWidth=Math.max(260,width-40);
  const [selection,setSelection]=useState<{id:string;order:string|null}>();
  const selectedBank=selection?.order===dashboardOrder?selection?.id:undefined;
  const [period,setPeriod]=useState<ChartPeriod>('6M');
  const [selectedMonth,setSelectedMonth]=useState<string>();
  const bank=banks.find(b=>b.id===selectedBank)??banks[0];
  const selectBank=useCallback((id:string)=>{setSelection({id,order:dashboardOrder});setSelectedMonth(undefined);},[dashboardOrder]);
  const reports=bank?calculateMonthlyReport(firstMonth,month,bank.currency,bank.opening_balance,payments.filter(p=>p.bank_account_id===bank.id),expenses.filter(e=>e.bank_account_id===bank.id)):[];
  const current=monthComparison(reports,month);
  const saving=current.income>current.expenses&&current.income>0,onSaved=saving?'text-ink-500':'text-foreground';
  const bankInsights=useMemo(()=>{
    const bank=data.banks.find(b=>b.id===selectedBank)??data.banks[0];
    return bank?bankMonthInsights({bankId:bank.id,currency:bank.currency,month,payments:data.payments,expenses:data.expenses,projectExpenses:data.projectExpenses,transfers:data.transfers}):null;
  },[data,selectedBank,month]);
  const chart=buildChartSeries(reports,period,month);
  const selected=chart.find(row=>row.month===selectedMonth)??chart.at(-1);
  const streak=onTrackStreak(reports,month);
  const hour=new Date().getHours(),greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  const chartW=Math.max(210,pageWidth-42),barWidth=Math.max(8,Math.min(20,Math.floor(chartW/(chart.length*2+chart.length*.8))));
  const groupGap=Math.max(8,Math.floor((chartW-8-chart.length*(barWidth*2+3))/chart.length));
  const chartData=chart.flatMap(row=>[
    {value:Math.max(0,row.income)/100,frontColor:incomeColor,barBorderColor:edge,barBorderWidth:1,spacing:3,label:row.label,labelWidth:barWidth*2+3,labelTextStyle:{fontSize:10,fontFamily:'AlbertMedium',color:muted},onPress:()=>setSelectedMonth(row.month)},
    {value:Math.max(0,row.expenses)/100,frontColor:expenseColor,barBorderColor:edge,barBorderWidth:1,spacing:groupGap,onPress:()=>setSelectedMonth(row.month)},
  ]);
  // The same for every account, so a swipe between accounts leaves it alone.
  const allAccounts=useMemo(()=>{
    const workCurrencies=currenciesIn(portfolio.committed,portfolio.pipeline,portfolio.left_to_collect);
    return <>
      <WorkInsights {...work} month={month}/>
      {overview.length>0&&<CardButton hint="Opens Reports" onPress={()=>router.push('/reports')}><Card.Header><Card.Title className="font-display">Money Overview</Card.Title><Card.Description>All accounts by currency, including hidden ones</Card.Description></Card.Header><Card.Body className="gap-2 pt-2">
        {overview.map((row,index)=><View key={row.currency}>{index>0&&<Separator className="mb-4 mt-1"/>}<Text className="font-medium text-muted">{row.currency}</Text>
          {([['Payment Methods',row.cash],['Receivables',row.receivable],['Payables',row.payable],...(row.customerCredit?[['Customer Credits',row.customerCredit] as const]:[])] as const).map(([label,value])=><View key={label} className="py-2 flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{label}</Text><Text className={'font-semibold '+(value>0&&label!=='Payment Methods'?'text-spend':'text-foreground')}>{formatMoney(value,row.currency)}</Text></View>)}
        </View>)}
      </Card.Body></CardButton>}
      {workCurrencies.length>0&&<CardButton hint="Opens Projects" onPress={()=>openList('Projects')}><Card.Header><Card.Title className="font-display">Project Overview</Card.Title><Card.Description>Contract balances include invoiced amounts; pipeline is unearned.</Card.Description></Card.Header><Card.Body className="gap-4">
      {workCurrencies.map((currency,index)=><View key={currency} className="gap-2">{index>0&&<Separator/>}<Text className="font-medium text-muted">{currency}</Text>{([['Committed Quotes',portfolio.committed[currency]??0],['Remaining Contract Amount',portfolio.left_to_collect[currency]??0],['Quotation Pipeline',portfolio.pipeline[currency]??0]] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{label}</Text><Text className="font-semibold text-foreground">{formatMoney(value,currency)}</Text></View>)}</View>)}
      </Card.Body></CardButton>}
      {legacy.length>0&&<Alert status="warning"><Alert.Indicator/><Alert.Content><Alert.Title>Unassigned Opening Balances</Alert.Title><Alert.Description>{legacy.map(x=>formatMoney(x.amount,x.currency)).join(', ')}</Alert.Description><Button size="sm" variant="ghost" className="mt-3" onPress={()=>router.push('/banks')}>Assign Balances</Button></Alert.Content></Alert>}
      {attention.length>0&&<Section title="Needs Attention"><ListGroup>{attention.map((item,index)=><View key={item.kind+item.id}>{index>0&&<Separator className="mx-4"/>}<ListGroup.Item onPress={()=>{
        if(item.kind==='bill')router.push({pathname:'/bill-detail',params:{id:item.id}});
        if(item.kind==='invoice')router.push({pathname:'/invoice-detail',params:{id:item.id}});
        if(item.kind==='project')router.push({pathname:'/project-detail',params:{id:item.id}});
        if(item.kind==='service')router.push({pathname:'/service-detail',params:{id:item.id}});
        if(item.kind==='payment'){const p=payments.find(p=>p.id===item.id);if(p)router.push({pathname:'/payment',params:{id:p.id,invoiceId:p.invoice_id}});}
      }}><ListGroup.ItemPrefix><IconCircle {...attentionLook[item.kind]}/></ListGroup.ItemPrefix><ListGroup.ItemContent><ListGroup.ItemTitle>{item.title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{item.subtitle}</ListGroup.ItemDescription></ListGroup.ItemContent>{item.amount!==undefined&&item.currency?<RowAmount amount={formatMoney(item.amount,item.currency)}/>:<ListGroup.ItemSuffix/>}</ListGroup.Item></View>)}</ListGroup></Section>}
    </>;
  },[attention,formatMoney,legacy,month,overview,payments,portfolio,work]);
  return <TabPage title="Dashboard" greeting={greeting+(firstName?', '+firstName:'')} actions={<><AmountsToggle className="border border-card-edge bg-surface"/>
        <PressableFeedback accessibilityRole="button" accessibilityLabel="Payment Methods" onPress={()=>router.push('/banks')} className="size-11 items-center justify-center rounded-full border border-card-edge bg-surface"><SvgXml xml={icons.money.replace(/black/g,String(foreground))} width={22} height={22}/></PressableFeedback></>}>
      {banks.length===0?<><Card className="bg-ink-500 p-4 gap-4"><Card.Body className="gap-3"><Text className="font-medium text-silver-300">Payment Methods</Text><Text className="font-display text-snow-500 text-3xl">{allBanks.length?'No Visible Accounts':'Add Your First Account'}</Text><Text className="font-normal text-silver-300">Track the money you receive, spend and transfer between accounts.</Text></Card.Body><Card.Footer><LimeButton onPress={()=>router.push(allBanks.length?'/banks':'/bank')}>{allBanks.length?'Manage Accounts':'Add Account'}</LimeButton></Card.Footer></Card>
        <Card className="p-4 gap-3"><Card.Title className="font-display">Income vs Expenses</Card.Title><Card.Body className="py-10 bg-background rounded-2xl items-center"><Text className="font-normal text-muted text-center">Add an account to see your monthly activity.</Text></Card.Body></Card>
        <View className="flex-row gap-4"><Card className="flex-1"><Card.Body className="gap-1"><Text className="font-medium text-foreground">Saved</Text><Text className="font-display text-foreground text-2xl">—</Text><Text className="font-normal text-foreground text-xs">of monthly income</Text></Card.Body></Card><Card className="flex-1 bg-tint-orange"><Card.Body className="gap-1"><Text className="font-medium text-on-orange">Spent</Text><Text className="font-display text-on-orange text-2xl">—</Text><Text className="font-normal text-on-orange text-xs">This Month</Text></Card.Body></Card></View></>:<>
        <AccountCards key={dashboardOrder ?? 'default'} cards={cards} month={shortMonthLabel(month)} onSelect={selectBank}/>
        {bank&&<>
          <PillTabs value={period} onChange={value=>{setPeriod(value);setSelectedMonth(undefined);}}><PillTrack>{CHART_PERIODS.map(value=><Tabs.Trigger key={value} value={value} className="flex-1 h-11"><Tabs.Label>{value}</Tabs.Label></Tabs.Trigger>)}</PillTrack></PillTabs>
          <Card className="p-4 gap-3">
            <Card.Header className="gap-2"><Card.Title className="font-display">Income vs Expenses</Card.Title><View className="flex-row gap-4"><View className="flex-row items-center gap-2"><View className="size-2 rounded-full bg-lime-500 border border-mark-edge"/><Text className="text-xs font-medium text-foreground">Income</Text></View><View className="flex-row items-center gap-2"><View className="size-2 rounded-full bg-orange-500 border border-mark-edge"/><Text className="text-xs font-medium text-foreground">Expenses</Text></View></View></Card.Header>
            <Card.Body className="gap-3">
              <View className="flex-row gap-3"><View className="flex-1"><Text className="font-normal text-muted text-xs">{selected?.label} Income</Text><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(selected?.income??0,bank.currency)}</Text></View><View className="flex-1"><Text className="font-normal text-muted text-xs">{selected?.label} Expenses</Text><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(selected?.expenses??0,bank.currency)}</Text></View></View>
              {chart.some(r=>r.income!==0||r.expenses!==0)?<View accessible accessibilityRole="image" accessibilityLabel={'Income and expenses. '+chart.map(r=>`${r.label}: ${formatMoney(r.income,bank.currency)} in, ${formatMoney(r.expenses,bank.currency)} out`).join('. ')}><BarChart key={bank.id+period} data={chartData} height={140} width={chartW} barWidth={barWidth} barBorderRadius={barWidth/2} initialSpacing={4} endSpacing={4} spacing={groupGap} hideYAxisText yAxisLabelWidth={0} yAxisThickness={0} xAxisThickness={0} hideRules noOfSections={3} disableScroll={period==='6M'} showScrollIndicator={false}/></View>:<View className="py-10 items-center bg-background rounded-2xl"><Text className="font-normal text-muted">No activity in this period</Text></View>}
            </Card.Body>
          </Card>
          <View className="flex-row gap-4">
            <Card className={'flex-1 p-4 '+(saving?'bg-lime-500':'bg-surface')}><Card.Body className="gap-1"><Text className={'font-medium '+onSaved}>Saved</Text><Text className={'font-display text-2xl '+onSaved} numberOfLines={1}>{current.income>0?Math.round((current.income-current.expenses)/current.income*100)+'%':'—'}</Text><Text className={'font-normal text-xs '+onSaved}>of monthly income</Text></Card.Body></Card>
            <Card className="flex-1 bg-tint-orange p-4"><Card.Body className="gap-1"><Text className="font-medium text-on-orange">Spent</Text><Text className="font-display text-on-orange text-2xl" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(current.expenses,bank.currency)}</Text><Text className="font-normal text-on-orange text-xs">{current.expensesChangePct==null?'This Month':`${current.expensesChangePct>=0?'+':''}${Math.round(current.expensesChangePct)}% vs ${shortMonthLabel(previousMonth(month))}`}</Text></Card.Body></Card>
          </View>
          {streak>0&&<Card className="bg-success-soft"><Card.Body className="flex-row justify-between items-center"><View className="flex-1 gap-1"><Card.Title className="text-on-lime">Savings Streak</Card.Title><Text className="font-normal text-on-lime">Consecutive months on track</Text></View><Text className="font-display text-on-lime text-3xl">{streak}</Text></Card.Body></Card>}
        </>}
      </>}
      {bank&&bankInsights&&<BankInsights data={bankInsights} currency={bank.currency} month={month} account={accountName(bank)}/>}
      {allAccounts}
  </TabPage>;
}
