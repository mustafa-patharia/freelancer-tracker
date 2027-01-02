import { memo } from 'react';
import { router } from 'expo-router';
import { Chip, Separator, useThemeColor } from 'heroui-native';
import { Card } from './surfaces';
import { View } from 'react-native';
import { Text } from './Text';
import { useCSSVariable } from 'uniwind';
import { PieChart } from 'react-native-gifted-charts';
import { CardButton } from './CardButton';
import { type Currency } from '../../../src/domain';
import { type bankMonthInsights, shortMonthLabel } from '../../../src/domain/home';
import { useMoney } from '../lib/privacy';
import { useModules } from '../lib/modules';
import { openList } from '../lib/open-list';

type BankInsightsProps = { data: ReturnType<typeof bankMonthInsights>; currency: Currency; month: string; account: string };
export const BankInsights = memo(function BankInsights({data,currency,month,account}: BankInsightsProps) {
  const formatMoney = useMoney(), modules = useModules();
  const [orange,surface]=useThemeColor(['warning','surface']);
  const [violet,neutral,edge]=useCSSVariable(['--color-violet-500','--color-mark-neutral','--color-mark-edge']).map(String);
  const spending = [
    {label:'Business and Project',value:data.business,color:violet},
    {label:'Project Costs',value:data.project,color:neutral},
    {label:'Personal',value:data.personal,color:orange},
  ];
  const chartData=spending.filter(row=>row.value>0).map(row=>({value:row.value,color:row.color}));
  const chartValid=data.total>0&&spending.every(row=>row.value>=0);
  return <>
    {modules.expenses&&<CardButton className="p-4 gap-4" hint="Opens Expenses" onPress={()=>openList('Expenses')}>
      <Card.Header><Card.Title className="font-display">Spending Breakdown</Card.Title><Card.Description>{shortMonthLabel(month)}, {account}</Card.Description></Card.Header>
      <Card.Body className="gap-4">
        {chartValid?<View pointerEvents="none" className="items-center"><PieChart data={chartData} donut radius={86} innerRadius={62} backgroundColor={surface} innerCircleColor={surface} strokeColor={edge} strokeWidth={1} centerLabelComponent={()=><View className="items-center px-2"><Text className="text-muted text-xs font-medium">Total Spent</Text><Text className="text-foreground text-lg font-display" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(data.total,currency)}</Text></View>}/></View>:<View className="items-center bg-background rounded-2xl py-4"><Text className="font-display text-foreground text-xl">{formatMoney(data.total,currency)}</Text><Text className="font-normal text-muted text-sm">{data.total===0?'No spending this month':'Net Spending'}</Text></View>}
        {spending.map(row=><View key={row.label} className="flex-row items-center gap-2"><View className="size-3 rounded-full" style={{backgroundColor:row.color}}/><Text className="text-sm text-muted font-medium flex-1">{row.label}</Text><Text className="font-semibold text-foreground">{formatMoney(row.value,currency)}</Text></View>)}
      </Card.Body>
    </CardButton>}
    <CardButton className="bg-tint-neutral p-4 gap-3" hint="Opens Transfers" onPress={()=>router.push('/transfers')}>
      <Card.Header><Text className="font-medium text-foreground">Net Account Movement, {shortMonthLabel(month)}</Text><Text className="font-display text-foreground text-3xl" numberOfLines={1} adjustsFontSizeToFit>{formatMoney(data.cashChange,currency)}</Text></Card.Header>
      <Card.Body className="gap-2">
        {([['Receipts',data.receipts],['Other Income',data.income],['Spending',-data.total],['Repayments and Advances',data.others],['Transfers In',data.incoming],['Transfers Out',-data.outgoing]] as const).filter(([label,amount])=>amount||!/Other|Advances/.test(label)).map(([label,amount])=><View key={label} className="flex-row justify-between gap-2"><Text className="font-normal text-foreground flex-1">{label}</Text><Text className="font-semibold text-foreground">{amount>0?'+':''}{formatMoney(amount,currency)}</Text></View>)}
      </Card.Body>
    </CardButton>
  </>;
});

export function WorkInsights({active,completed,pipeline,paid,open,loggedHours,reservedHours,unbilledServices,month}: {
  active:number; completed:number; pipeline:number; paid:number; open:number;
  loggedHours:number; reservedHours:number; unbilledServices:number; month:string;
}) {
  const [lime,orange,surface]=useThemeColor(['success','warning','surface']),edge=String(useCSSVariable('--color-mark-edge'));
  const invoiceCount=paid+open,modules=useModules();
  const progress=invoiceCount?Math.round(paid/invoiceCount*100):0;
  return <>
    {modules.projects && <View className="flex-row gap-4">
      <CardButton outerClassName="flex-1" className="flex-1 bg-surface p-4" hint="Opens Projects" onPress={()=>openList('Projects')}><Card.Body className="flex-1 gap-2"><Text className="font-medium text-foreground">Active Projects</Text><Text className="font-display text-foreground text-3xl">{active}</Text><Text className="font-normal text-foreground text-xs">{completed} completed</Text></Card.Body></CardButton>
      <CardButton outerClassName="flex-1" className="flex-1 bg-tint-violet p-4" hint="Opens Projects" onPress={()=>openList('Projects')}><Card.Body className="flex-1 gap-2"><Text className="font-medium text-on-violet">Project Pipeline</Text><Text className="font-display text-on-violet text-3xl">{pipeline}</Text><Text className="font-normal text-on-violet text-xs">In discussion or quoted</Text></Card.Body></CardButton>
    </View>}
    <CardButton className="p-4 gap-3" hint="Opens Invoices" onPress={()=>openList('Invoices')}>
      <Card.Header className="flex-row items-center gap-2"><Card.Title className="font-display">Invoice Collection</Card.Title>{invoiceCount>0&&<Chip variant="soft" color="success">{progress}% paid</Chip>}</Card.Header>
      <Card.Body className="flex-row items-center gap-4">
        {invoiceCount>0&&<View pointerEvents="none"><PieChart donut data={[{value:paid,color:lime},{value:open,color:orange}].filter(d=>d.value>0)} radius={44} innerRadius={32} backgroundColor={surface} innerCircleColor={surface} strokeColor={edge} strokeWidth={1} centerLabelComponent={()=><Text className="font-display text-foreground text-lg">{invoiceCount}</Text>}/></View>}
        <View className="gap-3 flex-1"><View className="flex-row justify-between"><Text className="text-muted font-normal">Paid</Text><Text className="text-foreground font-semibold">{paid}</Text></View><Separator/><View className="flex-row justify-between"><Text className="text-muted font-normal">Not Fully Paid</Text><Text className="text-foreground font-semibold">{open}</Text></View>{!invoiceCount&&<Text className="text-muted font-normal text-xs">No invoices created yet.</Text>}</View>
      </Card.Body>
    </CardButton>
    {modules.services&&<CardButton className="bg-tint-violet-strong p-4 gap-3" hint="Opens Services" onPress={()=>openList('Services')}>
      <Card.Header><Text className="font-display text-on-violet text-lg">Service Hours</Text><Text className="font-normal text-on-violet text-xs">{shortMonthLabel(month)}, all clients</Text></Card.Header>
      <Card.Body className="gap-3">
        <View className="flex-row gap-4"><View className="flex-1 gap-1"><Text className="font-display text-on-violet text-3xl">{Number(loggedHours.toFixed(2))} h</Text><Text className="font-normal text-on-violet text-sm">Logged This Month</Text></View><View className="flex-1 gap-1"><Text className="font-display text-on-violet text-3xl">{Number(reservedHours.toFixed(2))} h</Text><Text className="font-normal text-on-violet text-sm">Reserved This Month</Text></View></View>
        <Chip variant="soft" className={unbilledServices?'bg-tint-orange':'bg-tint-violet'}><Chip.Label className={unbilledServices?'text-on-orange':'text-on-violet'}>{unbilledServices} unbilled service{unbilledServices===1?'':'s'}</Chip.Label></Chip>
      </Card.Body>
    </CardButton>}
  </>;
}
