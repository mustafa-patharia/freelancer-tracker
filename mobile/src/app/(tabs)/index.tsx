import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Button, Card, Chip, ListGroup, Separator, Tabs, useThemeColor } from 'heroui-native';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarChart } from 'react-native-gifted-charts';
import { amountDueIn, bankLedger, calculateInvoice, calculateMonthlyReport, calculatePortfolio, calculateProject, calculateService, currenciesIn, financialOverview, formatMoney, roundDecimal } from '../../../../src/domain';
import { attentionItems, bankMonthInsights, buildChartSeries, CHART_PERIODS, monthComparison, onTrackStreak, previousMonth, shortMonthLabel, type ChartPeriod } from '../../../../src/domain/home';
import { readMoneyJournal } from '../../../../src/data/repositories/moneyJournal';
import { listCashExpenses } from '../../../../src/data/repositories/cashExpenses';
import { listLegacyOpeningBalances } from '../../../../src/data/repositories/settings';
import { useAppData } from '../../lib/app-data';
import { today } from '../../lib/form';
import { BankInsights, WorkInsights } from '../../components/HomeInsights';

export default function HomeScreen(){
  const {db,repos}=useAppData();
  const [incomeColor,expenseColor,foreground,muted]=useThemeColor(['accent','warning','foreground','muted']);
  const [revision,setRevision]=useState(0);
  useFocusEffect(useCallback(()=>{setRevision(value=>value+1);},[]));
  const day=today(),month=day.slice(0,7);
  // Re-read committed records on focus, not every chart tap or bank swipe.
  const data=useMemo(()=>{
    const allBanks=repos.bankAccounts.list(),banks=allBanks.filter(b=>b.show_on_dashboard===1);
    const payments=repos.payments.list(),expenses=listCashExpenses(db),transfers=repos.bankTransfers.list(),invoices=repos.invoices.list();
    const projects=repos.projects.list(),services=repos.services.list(),logs=repos.serviceTimeLogs.list(),projectExpenses=repos.expenseItems.list();
    const paidByBill=new Map<string,number>();
    for(const payment of repos.payables.listPayments())paidByBill.set(payment.bill_id,(paidByBill.get(payment.bill_id)??0)+payment.amount);
    const bills=repos.payables.list().map(bill=>({...bill,outstanding:bill.amount-(paidByBill.get(bill.id)??0)}));
    const attention=attentionItems({today:day,payments,invoices,projects,services,logs,bills});
    const overview=financialOverview(readMoneyJournal(db));
    for(const b of allBanks)if(!overview.some(row=>row.currency===b.currency))overview.push({currency:b.currency,cash:0,receivable:0,payable:0,customerCredit:0});
    const billedServices=services.map(service=>({id:service.id,currency:service.currency,amount:calculateService(service,logs).amount}));
    const invoiceCalcs=invoices.map(invoice=>({invoice,calculation:calculateInvoice(invoice,payments,billedServices)}));
    const portfolio=calculatePortfolio([],projects.map(project=>({project,calculation:calculateProject(project,invoiceCalcs,payments)}))).totals;
    const firstName=repos.settings.get('name')?.trim().split(/\s+/)[0];
    const earliest=[...payments.flatMap(p=>p.date_received?[p.date_received.slice(0,7)]:[]),...expenses.map(e=>e.month),previousMonth(month)].sort()[0];
    const paid=invoiceCalcs.filter(({calculation})=>calculation.status==='PAID').length;
    const work={active:projects.filter(p=>p.status==='In Progress').length,completed:projects.filter(p=>p.status==='Completed').length,pipeline:projects.filter(p=>p.status==='Quotation Sent'||p.status==='In Discussion').length,paid,open:invoices.length-paid,loggedHours:logs.filter(l=>l.work_date.slice(0,7)===month).reduce((sum,l)=>sum+l.hours,0),reservedHours:services.filter(s=>s.service_month===month).reduce((sum,s)=>sum+(s.hours_reserved??0),0),unbilledServices:services.filter(s=>!invoices.some(i=>i.service_ids.includes(s.id))).length};
    return {allBanks,banks,payments,expenses,transfers,invoices,attention,overview,portfolio,firstName,projectExpenses,work,legacy:listLegacyOpeningBalances(db),firstMonth:repos.settings.get('first_month_tracked')||earliest,revision};
  },[db,repos,revision,day,month]);
  const {allBanks,banks,payments,expenses,transfers,invoices,attention,overview,portfolio,firstName,legacy,firstMonth,projectExpenses,work}=data;
  const workCurrencies=currenciesIn(portfolio.committed,portfolio.pipeline,portfolio.left_to_collect);
  const {width}=useWindowDimensions();
  const pageWidth=Math.max(260,width-40);
  const pager=useRef<ComponentRef<typeof ScrollView>>(null);
  const [selectedBank,setSelectedBank]=useState<string>();
  const [period,setPeriod]=useState<ChartPeriod>('6M');
  const [selectedMonth,setSelectedMonth]=useState<string>();
  const bank=banks.find(b=>b.id===selectedBank)??banks[0];
  const bankIds=banks.map(b=>b.id).join(','),bankIndex=banks.findIndex(b=>b.id===bank?.id);
  useEffect(()=>{if(bankIndex>=0)pager.current?.scrollTo({x:bankIndex*pageWidth,animated:false});},[bankIds,bankIndex,pageWidth]);
  const reports=bank?calculateMonthlyReport(firstMonth,month,bank.currency,bank.opening_balance,payments.filter(p=>p.bank_account_id===bank.id),expenses.filter(e=>e.bank_account_id===bank.id)):[];
  const current=monthComparison(reports,month);
  const bankInsights=bank?bankMonthInsights({bankId:bank.id,currency:bank.currency,month,payments,expenses,projectExpenses,transfers}):null;
  const chart=buildChartSeries(reports,period,month);
  const selected=chart.find(row=>row.month===selectedMonth)??chart.at(-1);
  const streak=onTrackStreak(reports,month);
  const hour=new Date().getHours(),greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  const chartW=Math.max(210,pageWidth-42),barWidth=Math.max(8,Math.min(20,Math.floor(chartW/(chart.length*2+chart.length*.8))));
  const groupGap=Math.max(8,Math.floor((chartW-8-chart.length*(barWidth*2+3))/chart.length));
  const chartData=chart.flatMap(row=>[
    {value:row.income/100,frontColor:incomeColor,barBorderColor:foreground,barBorderWidth:1,spacing:3,label:row.label,labelWidth:barWidth*2+3,labelTextStyle:{fontSize:10,fontFamily:'AlbertMedium',color:muted},onPress:()=>setSelectedMonth(row.month)},
    {value:row.expenses/100,frontColor:expenseColor,barBorderColor:foreground,barBorderWidth:1,spacing:groupGap,onPress:()=>setSelectedMonth(row.month)},
  ]);
  return <SafeAreaView edges={['top']} style={{flex:1}}>
    <ScrollView className="flex-1" contentContainerClassName="p-5 gap-4 pb-6" showsVerticalScrollIndicator={false}>
      <View className="flex-row justify-between items-end">
        <View className="flex-1 gap-1"><Text className="font-normal text-muted">{greeting}{firstName?', '+firstName:''}</Text><Text className="text-[34px] font-display text-foreground">Your money</Text></View>
        <Button size="sm" variant="ghost" onPress={()=>router.push('/banks')}>Manage</Button>
      </View>
      {banks.length===0?<><Card className="bg-ink-500 p-5 gap-4"><Card.Body className="gap-3"><Text className="font-medium text-silver-300">Bank balances</Text><Text className="font-display text-snow-500 text-3xl">{allBanks.length?'No visible bank accounts':'Add your first bank'}</Text><Text className="font-normal text-silver-300">Track the money you receive, spend and transfer between accounts.</Text></Card.Body><Card.Footer><Button onPress={()=>router.push(allBanks.length?'/banks':'/bank')}>{allBanks.length?'Manage accounts':'Add bank account'}</Button></Card.Footer></Card>
        <Card className="p-5 gap-3"><Card.Title className="font-display">Income vs expenses</Card.Title><Card.Body className="py-10 bg-background rounded-2xl items-center"><Text className="font-normal text-muted text-center">Add a bank account to see your monthly activity.</Text></Card.Body></Card>
        <View className="flex-row gap-3"><Card className="flex-1 bg-snow-500"><Card.Body className="gap-1"><Text className="font-medium text-ink-500">Saved</Text><Text className="font-display text-ink-500 text-2xl">—</Text><Text className="font-normal text-ink-500 text-xs">of monthly income</Text></Card.Body></Card><Card className="flex-1 bg-orange-200"><Card.Body className="gap-1"><Text className="font-medium text-ink-500">Spent</Text><Text className="font-display text-ink-500 text-2xl">—</Text><Text className="font-normal text-ink-500 text-xs">This month</Text></Card.Body></Card></View></>:<>
        <ScrollView ref={pager} horizontal showsHorizontalScrollIndicator={false} pagingEnabled decelerationRate="fast" onMomentumScrollEnd={event=>{const item=banks[Math.round(event.nativeEvent.contentOffset.x/pageWidth)];if(item){setSelectedBank(item.id);setSelectedMonth(undefined);}}}>
          {banks.map(b=>{
            const ledger=bankLedger(b,payments,expenses,transfers);
            const received=payments.filter(p=>p.bank_account_id===b.id&&p.status==='Received'&&p.date_received?.slice(0,7)===month).reduce((sum,p)=>sum+p.amount,0);
            const collect=invoices.filter(i=>i.pay_to_bank_id===b.id).reduce((sum,i)=>{
              const c=calculateInvoice(i,payments),due=amountDueIn(i,b.currency);
              return sum+(c.status==='PAID'||due==null?0:c.paid_currency===b.currency?c.receivable:roundDecimal(due*Math.max(0,1-c.applied/i.billed_amount)));
            },0);
            return <View key={b.id} style={{width:pageWidth}}>
              <Card className="bg-ink-500 p-5 gap-4">
                <Card.Header className="flex-row items-center justify-between"><Text className="text-snow-500 font-medium flex-1" numberOfLines={1}>{b.nickname||b.bank_name}</Text><Chip variant="soft" className="bg-ink-400"><Chip.Label className="text-snow-500">{b.currency}</Chip.Label></Chip></Card.Header>
                <Card.Body className="gap-2">
                  <Text className="font-normal text-silver-300">Balance</Text>
                  <Text className="text-snow-500 font-display text-[36px] tabular-nums" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(ledger.balance,b.currency)}</Text>
                  <Separator className="bg-ink-300 my-2"/>
                  <View className="flex-row gap-4">
                    <View className="flex-1 gap-1"><Text className="font-normal text-silver-300 text-xs">Received in {shortMonthLabel(month)}</Text><Text className="font-semibold text-snow-500 text-lg" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(received,b.currency)}</Text></View>
                    <View className="flex-1 gap-1"><Text className="font-normal text-silver-300 text-xs">To collect</Text><Text className="font-semibold text-orange-300 text-lg" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(collect,b.currency)}</Text></View>
                  </View>
                </Card.Body>
                <Card.Footer className="flex-row gap-2"><Button variant="tertiary" className="bg-ink-400 flex-1" size="sm" onPress={()=>router.push({pathname:'/bank-detail',params:{id:b.id}})}><Button.Label className="text-snow-500">Account details</Button.Label></Button><Button size="sm" className="flex-1" onPress={()=>router.push({pathname:'/transfer',params:{from:b.id}})}>Transfer</Button></Card.Footer>
              </Card>
            </View>;
          })}
        </ScrollView>
        {banks.length>1&&<View className="flex-row justify-center gap-2">{banks.map(b=><View key={b.id} className={b.id===bank?.id?'w-4 h-1.5 rounded-full bg-ink-500':'size-1.5 rounded-full bg-silver-500'}/>)}</View>}
        {bank&&<>
          <Tabs value={period} onValueChange={value=>{setPeriod(value as ChartPeriod);setSelectedMonth(undefined);}}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>{CHART_PERIODS.map(value=><Tabs.Trigger key={value} value={value} className="flex-1"><Tabs.Label>{value}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
          <Card className="p-5 gap-3">
            <Card.Header className="gap-2"><Card.Title className="font-display">Income vs expenses</Card.Title><View className="flex-row gap-4"><View className="flex-row items-center gap-1.5"><View className="size-2 rounded-full bg-lime-500 border border-ink-500"/><Text className="text-xs font-medium text-foreground">Income</Text></View><View className="flex-row items-center gap-1.5"><View className="size-2 rounded-full bg-orange-500 border border-ink-500"/><Text className="text-xs font-medium text-foreground">Expenses</Text></View></View></Card.Header>
            <Card.Body className="gap-3">
              <View className="flex-row gap-3"><View className="flex-1"><Text className="font-normal text-muted text-xs">{selected?.label} income</Text><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(selected?.income??0,bank.currency)}</Text></View><View className="flex-1"><Text className="font-normal text-muted text-xs">{selected?.label} expenses</Text><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(selected?.expenses??0,bank.currency)}</Text></View></View>
              {chart.some(r=>r.income!==0||r.expenses!==0)?<BarChart key={bank.id+period} data={chartData} height={140} width={chartW} barWidth={barWidth} barBorderRadius={barWidth/2} initialSpacing={4} endSpacing={4} spacing={groupGap} hideYAxisText yAxisLabelWidth={0} yAxisThickness={0} xAxisThickness={0} hideRules noOfSections={3} disableScroll={period==='6M'} showScrollIndicator={false}/>:<View className="py-10 items-center bg-background rounded-2xl"><Text className="font-normal text-muted">No activity in this period</Text></View>}
            </Card.Body>
          </Card>
          <View className="flex-row gap-3">
            <Card className={'flex-1 p-4 '+(current.income>current.expenses&&current.income>0?'bg-lime-500':'bg-snow-500')}><Card.Body className="gap-1"><Text className="font-medium text-ink-500">Saved</Text><Text className="font-display text-ink-500 text-2xl" numberOfLines={1}>{current.income>0?Math.round((current.income-current.expenses)/current.income*100)+'%':'—'}</Text><Text className="font-normal text-ink-500 text-xs">of monthly income</Text></Card.Body></Card>
            <Card className="flex-1 bg-orange-200 p-4"><Card.Body className="gap-1"><Text className="font-medium text-ink-500">Spent</Text><Text className="font-display text-ink-500 text-2xl" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(current.expenses,bank.currency)}</Text><Text className="font-normal text-ink-500 text-xs">{current.expensesChangePct==null?'This month':`${current.expensesChangePct>=0?'+':''}${Math.round(current.expensesChangePct)}% vs ${shortMonthLabel(previousMonth(month))}`}</Text></Card.Body></Card>
          </View>
          {streak>0&&<Card className="bg-lime-100"><Card.Body className="flex-row justify-between items-center"><View className="flex-1 gap-1"><Card.Title className="text-ink-500">Savings streak</Card.Title><Text className="font-normal text-ink-500">Consecutive months on track</Text></View><Text className="font-display text-ink-500 text-3xl">{streak}</Text></Card.Body></Card>}
        </>}
      </>}
      {bank&&bankInsights&&<BankInsights data={bankInsights} currency={bank.currency} month={month} account={bank.nickname||bank.bank_name}/>}
      <WorkInsights {...work} month={month}/>
      {overview.length>0&&<Card><Card.Header><Card.Title className="font-display">Money overview</Card.Title><Card.Description>All accounts, including hidden banks · by currency</Card.Description></Card.Header><Card.Body className="gap-4">
        {overview.map((row,index)=><View key={row.currency} className="gap-2">{index>0&&<Separator/>}<Text className="font-medium text-muted">{row.currency}</Text>
          {([['Bank balance',row.cash],['Clients owe you',row.receivable],['You owe vendors',row.payable],...(row.customerCredit?[['Customer credits',row.customerCredit] as const]:[])] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{label}</Text><Text className="font-semibold text-foreground">{formatMoney(value,row.currency)}</Text></View>)}
        </View>)}
      </Card.Body><Card.Footer className="flex-row flex-wrap gap-2 pt-3"><Button variant="outline" size="sm" className="border-ink-500" onPress={()=>router.push('/invoices')}>Invoices</Button><Button variant="outline" size="sm" className="border-ink-500" onPress={()=>router.push('/bills')}>Vendor bills</Button><Button variant="outline" size="sm" className="border-ink-500" onPress={()=>router.push('/reports')}>Reports</Button></Card.Footer></Card>}
      {workCurrencies.length>0&&<Card><Card.Header><Card.Title className="font-display">Project overview</Card.Title><Card.Description>Contract balances include invoiced amounts; pipeline is not yet earned.</Card.Description></Card.Header><Card.Body className="gap-4">
      {workCurrencies.map((currency,index)=><View key={currency} className="gap-2">{index>0&&<Separator/>}<Text className="font-medium text-muted">{currency}</Text>{([['Committed quotes',portfolio.committed[currency]??0],['Remaining contract amount',portfolio.left_to_collect[currency]??0],['Quotation pipeline',portfolio.pipeline[currency]??0]] as const).map(([label,value])=><View key={label} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{label}</Text><Text className="font-semibold text-foreground">{formatMoney(value,currency)}</Text></View>)}</View>)}
      </Card.Body><Card.Footer className="pt-3"><Button variant="secondary" size="sm" className="bg-ink-500" onPress={()=>router.push('/(tabs)/work')}><Button.Label className="text-snow-500">View work</Button.Label></Button></Card.Footer></Card>}
      {legacy.length>0&&<Alert status="warning"><Alert.Indicator/><Alert.Content><Alert.Title>Unassigned opening balances</Alert.Title><Alert.Description>{legacy.map(x=>formatMoney(x.amount,x.currency)).join(', ')}</Alert.Description><Button size="sm" variant="ghost" onPress={()=>router.push('/banks')}>Assign balances</Button></Alert.Content></Alert>}
      {attention.length>0&&<View className="gap-3"><Text className="text-foreground font-display text-xl">Needs attention</Text><ListGroup>{attention.map((item,index)=><View key={item.kind+item.id}>{index>0&&<Separator/>}<ListGroup.Item onPress={()=>{
        if(item.kind==='bill')router.push({pathname:'/bill-detail',params:{id:item.id}});
        if(item.kind==='invoice')router.push({pathname:'/invoice-detail',params:{id:item.id}});
        if(item.kind==='project')router.push({pathname:'/project-detail',params:{id:item.id}});
        if(item.kind==='service')router.push({pathname:'/service-detail',params:{id:item.id}});
        if(item.kind==='payment'){const p=payments.find(p=>p.id===item.id);if(p)router.push({pathname:'/payment',params:{id:p.id,invoiceId:p.invoice_id}});}
      }}><ListGroup.ItemContent><ListGroup.ItemTitle>{item.title}</ListGroup.ItemTitle><ListGroup.ItemDescription>{item.subtitle}</ListGroup.ItemDescription></ListGroup.ItemContent><ListGroup.ItemSuffix>{item.amount!==undefined&&item.currency?<Text className="font-medium text-foreground">{formatMoney(item.amount,item.currency)}</Text>:undefined}</ListGroup.ItemSuffix></ListGroup.Item></View>)}</ListGroup></View>}
    </ScrollView>
  </SafeAreaView>;
}
