import { router } from 'expo-router';
import { Button, Card, Chip, Separator, useThemeColor } from 'heroui-native';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { PieChart } from 'react-native-gifted-charts';
import { formatMoney, type Currency } from '../../../src/domain';
import { type bankMonthInsights, shortMonthLabel } from '../../../src/domain/home';

type BankInsightsProps = { data: ReturnType<typeof bankMonthInsights>; currency: Currency; month: string; account: string };
export function BankInsights({data,currency,month,account}: BankInsightsProps) {
  const [orange,surface,ink]=useThemeColor(['warning','surface','foreground']);
  const violet=String(useCSSVariable('--color-violet-500'));
  const spending = [
    {label:'Freelance & other business',value:data.business,color:violet},
    {label:'Project costs',value:data.project,color:ink},
    {label:'Personal',value:data.personal,color:orange},
  ];
  const chartData=spending.filter(row=>row.value>0).map(row=>({value:row.value,color:row.color}));
  const chartValid=data.total>0&&spending.every(row=>row.value>=0);
  return <>
    <Card className="p-5 gap-4">
      <Card.Header><Card.Title className="font-display">Spending breakdown</Card.Title><Card.Description>{shortMonthLabel(month)} · {account}</Card.Description></Card.Header>
      <Card.Body className="gap-4">
        {chartValid?<View className="items-center"><PieChart data={chartData} donut radius={86} innerRadius={62} backgroundColor={surface} innerCircleColor={surface} strokeColor={ink} strokeWidth={1} centerLabelComponent={()=><View className="items-center px-2"><Text className="text-muted text-xs font-medium">Total spent</Text><Text className="text-foreground text-lg font-display" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(data.total,currency)}</Text></View>}/></View>:<View className="items-center bg-background rounded-2xl py-5"><Text className="font-display text-foreground text-xl">{formatMoney(data.total,currency)}</Text><Text className="font-normal text-muted text-sm">{data.total===0?'No spending this month':'Net spending'}</Text></View>}
        {spending.map(row=><View key={row.label} className="flex-row items-center gap-2"><View className="size-3 rounded-full" style={{backgroundColor:row.color}}/><Text className="text-sm text-muted font-medium flex-1">{row.label}</Text><Text className="font-semibold text-foreground">{formatMoney(row.value,currency)}</Text></View>)}
      </Card.Body><Card.Footer className="pt-3"><Button size="sm" variant="secondary" className="bg-ink-500" onPress={()=>router.push('/expenses')}><Button.Label className="text-snow-500">View expenses</Button.Label></Button></Card.Footer>
    </Card>
    <Card className="bg-silver-200 p-5 gap-3">
      <Card.Header><Text className="font-medium text-ink-500">Net account movement · {shortMonthLabel(month)}</Text><Text className="font-display text-ink-500 text-3xl" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(data.cashChange,currency)}</Text></Card.Header>
      <Card.Body className="gap-2">
        {([['Receipts',data.receipts],['Spending',-data.total],['Transfers in',data.incoming],['Transfers out',-data.outgoing]] as const).map(([label,amount])=><View key={label} className="flex-row justify-between gap-2"><Text className="font-normal text-ink-500 flex-1">{label}</Text><Text className="font-semibold text-ink-500">{amount>0?'+':''}{formatMoney(amount,currency)}</Text></View>)}
      </Card.Body><Card.Footer className="pt-3"><Button size="sm" variant="secondary" className="bg-ink-500" onPress={()=>router.push('/transfers')}><Button.Label className="text-snow-500">View transfers</Button.Label></Button></Card.Footer>
    </Card>
  </>;
}

export function WorkInsights({active,completed,pipeline,paid,open,loggedHours,reservedHours,unbilledServices,month}: {
  active:number; completed:number; pipeline:number; paid:number; open:number;
  loggedHours:number; reservedHours:number; unbilledServices:number; month:string;
}) {
  const [lime,orange,surface,ink]=useThemeColor(['accent','warning','surface','foreground']);
  const invoiceCount=paid+open;
  const progress=invoiceCount?Math.round(paid/invoiceCount*100):0;
  return <>
    <View className="flex-row gap-3">
      <Card className="flex-1 bg-snow-500 p-4"><Card.Body className="flex-1 gap-2"><Text className="font-medium text-ink-500">Active projects</Text><Text className="font-display text-ink-500 text-3xl">{active}</Text><Text className="font-normal text-ink-500 text-xs">{completed} completed</Text></Card.Body><Card.Footer className="pt-3"><Button size="sm" variant="secondary" className="bg-ink-500" onPress={()=>router.push('/(tabs)/work')}><Button.Label className="text-snow-500">View work</Button.Label></Button></Card.Footer></Card>
      <Card className="flex-1 bg-silver-200 p-4"><Card.Body className="flex-1 gap-2"><Text className="font-medium text-ink-500">Project pipeline</Text><Text className="font-display text-ink-500 text-3xl">{pipeline}</Text><Text className="font-normal text-ink-500 text-xs">In discussion or quoted</Text></Card.Body><Card.Footer className="pt-3"><Button size="sm" variant="secondary" className="bg-ink-500" onPress={()=>router.push('/(tabs)/work')}><Button.Label className="text-snow-500">View work</Button.Label></Button></Card.Footer></Card>
    </View>
    <Card className="p-5 gap-3">
      <Card.Header className="flex-row items-center justify-between gap-2"><Card.Title className="font-display">Invoice collection</Card.Title>{invoiceCount>0&&<Chip variant="soft" color="success">{progress}% paid</Chip>}</Card.Header>
      <Card.Body className="flex-row items-center gap-4">
        {invoiceCount>0&&<PieChart donut data={[{value:paid,color:lime},{value:open,color:orange}].filter(d=>d.value>0)} radius={44} innerRadius={32} backgroundColor={surface} innerCircleColor={surface} strokeColor={ink} strokeWidth={1} centerLabelComponent={()=><Text className="font-display text-foreground text-lg">{invoiceCount}</Text>}/>}
        <View className="gap-3 flex-1"><View className="flex-row justify-between"><Text className="text-muted font-normal">Paid</Text><Text className="text-foreground font-semibold">{paid}</Text></View><Separator/><View className="flex-row justify-between"><Text className="text-muted font-normal">Not fully paid</Text><Text className="text-foreground font-semibold">{open}</Text></View>{!invoiceCount&&<Text className="text-muted font-normal text-xs">No invoices created yet.</Text>}</View>
      </Card.Body><Card.Footer className="pt-3"><Button size="sm" variant="secondary" className="bg-ink-500" onPress={()=>router.push('/invoices')}><Button.Label className="text-snow-500">View invoices</Button.Label></Button></Card.Footer>
    </Card>
    <Card className="bg-violet-300 p-5 gap-3">
      <Card.Header><Text className="font-display text-ink-500 text-lg">Service hours</Text><Text className="font-normal text-ink-500 text-xs">{shortMonthLabel(month)} · all clients</Text></Card.Header>
      <Card.Body className="gap-3">
        <View className="flex-row gap-4"><View className="flex-1 gap-1"><Text className="font-display text-ink-500 text-3xl">{Number(loggedHours.toFixed(2))} h</Text><Text className="font-normal text-ink-500 text-sm">Logged this month</Text></View><View className="flex-1 gap-1"><Text className="font-display text-ink-500 text-3xl">{Number(reservedHours.toFixed(2))} h</Text><Text className="font-normal text-ink-500 text-sm">Reserved this month</Text></View></View>
        <Text className="font-medium text-violet-900">{unbilledServices} unbilled service{unbilledServices===1?'':'s'}</Text>
      </Card.Body><Card.Footer className="pt-3"><Button variant="secondary" size="sm" className="bg-ink-500" onPress={()=>router.push('/services')}><Button.Label className="text-snow-500">View services</Button.Label></Button></Card.Footer>
    </Card>
  </>;
}
