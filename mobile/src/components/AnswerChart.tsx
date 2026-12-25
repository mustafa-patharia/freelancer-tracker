import { useState, type ReactNode } from 'react';
import { Card } from './surfaces';
import { type GestureResponderEvent, Text, useWindowDimensions, View } from 'react-native';
import { BarChart, LineChart, PieChart } from 'react-native-gifted-charts';
import { useCSSVariable } from 'uniwind';
import type { ChartSpec } from '../../../src/data/assistant';
import { shortMonthLabel } from '../../../src/domain/home';
import { hideFigures, useAmountsHidden, useMoney } from '../lib/privacy';

const isTime = (label: string) => /^\d{4}(-\d{2}){0,2}$/.test(label);
/** '2026-09' reads as 'Sep 2026', and '2026-09-05' as '5 Sep 2026'. */
function fullLabel(label: string) {
  if (!isTime(label) || label.length === 4) return label;
  const month = `${shortMonthLabel(label)} ${label.slice(0, 4)}`;
  return label.length === 7 ? month : `${Number(label.slice(8))} ${month}`;
}
const shortLabel = (label: string) => label.length === 7 ? shortMonthLabel(label) : label.length === 10 ? `${Number(label.slice(8))} ${shortMonthLabel(label)}` : label;

/** Draws a chart the assistant asked for. Its figures come from the records, and every value can also be read as text. */
export function AnswerChart({ chart }: { chart: ChartSpec }) {
  const money = useMoney(), hidden = useAmountsHidden(), { width } = useWindowDimensions();
  const [picked, setPicked] = useState(chart.points.length - 1);
  const color = useCSSVariable(['--color-lime-500', '--color-orange-500', '--color-violet-500', '--color-mark-neutral', '--color-mark-rest', '--color-line-lime', '--color-line-orange', '--color-line-violet', '--color-muted', '--color-surface', '--color-mark-edge']).map(String);
  const [lime, orange, violet, neutral, rest, limeLine, orangeLine, violetLine, muted, surface, edge] = color;
  const { currency, points, series, type } = chart;
  const show = (value: number) => currency ? money(value, currency) : String(Math.round(value * 100) / 100);

  // Money in is lime and money out is orange, as everywhere else in the app.
  const used = new Set<number>();
  const fills = series.map(name => {
    const wanted = /spending|to pay/i.test(name) ? 1 : /income|received|amount|billed|balance/i.test(name) ? 0 : 2;
    const slot = [wanted, 2, 0, 1].find(index => !used.has(index))!;
    used.add(slot);
    return { fill: [lime, orange, violet][slot]!, line: [limeLine, orangeLine, violetLine][slot]! };
  });
  const slices = points.map((point, index) => point.label === 'Others' ? rest! : [lime, violet, orange, neutral, rest][index]!);

  const timeline = type !== 'pie' && points.every(point => isTime(point.label));
  const inner = Math.max(210, width - 82), groups = points.length, spot = points[Math.min(picked, groups - 1)]!;
  const bar = Math.max(6, Math.min(20, Math.floor(inner / (groups * (series.length + 1.6))))), gap = Math.max(6, Math.floor((inner - 8 - groups * (bar * series.length + 3 * (series.length - 1))) / groups));
  // A long history starts at its newest month and scrolls back.
  const group = bar * series.length + 3 * (series.length - 1), scrolls = 8 + groups * (group + gap) - gap > inner;
  const step = Math.max(14, (inner - 48) / Math.max(1, groups - 1)), every = Math.ceil(groups / 6), long = step * (groups - 1) + 48 > inner + 1;
  const slide = { bar: { origin: 4 - gap / 2, size: group + gap, touch: !scrolls }, line: { origin: 24 - step / 2, size: step, touch: !long } }[type === 'line' ? 'line' : 'bar'];
  const labelStyle = { fontSize: 11, fontFamily: 'AlbertMedium', color: muted };
  const spoken = `${chart.title}. ` + points.map(point => `${fullLabel(point.label)}: ${point.values.map((value, index) => `${series.length > 1 ? series[index] + ' ' : ''}${show(value)}`).join(', ')}`).join('. ');
  const most = Math.max(...points.flatMap(point => point.values.map(Math.abs)), 1);
  const scaled = (value: number) => currency ? value / 100 : value;
  // With months below zero, the scale is split at zero and the month names move under the lowest bar.
  const values = points.flatMap(point => point.values.map(scaled)), high = Math.max(0, ...values), low = Math.min(0, ...values), stepValue = Math.max(high, -low) / 3 || 1;
  const above = Math.max(1, Math.ceil(high / stepValue)), below = Math.ceil(-low / stepValue), stepHeight = 140 / (above + below);
  const split = below ? { noOfSections: above, stepValue, stepHeight, maxValue: above * stepValue, noOfSectionsBelowXAxis: below, labelsDistanceFromXaxis: below * stepHeight, xAxisThickness: 1, xAxisColor: rest } : { noOfSections: 3, height: 140, xAxisThickness: 0 };

  return <Card className="p-5 gap-4">
    <Card.Header className="gap-2"><Card.Title className="font-display">{hidden ? hideFigures(chart.title) : chart.title}</Card.Title>
      {series.length > 1 && <View className="flex-row flex-wrap gap-x-4 gap-y-1">{series.map((name, index) => <View key={name} className="flex-row items-center gap-1.5"><View className="size-2 rounded-full border border-mark-edge" style={{ backgroundColor: fills[index]!.fill }}/><Text className="text-xs font-medium text-foreground">{name}</Text></View>)}</View>}
    </Card.Header>
    <Card.Body className="gap-4">
      {type === 'pie' ? <>
        <View className="items-center" pointerEvents="none"><PieChart donut innerCircleColor={surface} centerLabelComponent={() => <View className="w-24 items-center"><Text className="text-xs font-medium text-muted">Total</Text><Text className="font-display text-lg text-foreground" numberOfLines={1} adjustsFontSizeToFit>{show(points.reduce((sum, point) => sum + point.values[0]!, 0))}</Text></View>} data={points.map((point, index) => ({ value: point.values[0]!, color: slices[index]! }))} radius={86} innerRadius={62} strokeColor={edge} strokeWidth={1}/></View>
        <View className="gap-3">{points.map((point, index) => <View key={point.label} className="flex-row items-center gap-2"><View className="size-3 rounded-full border border-mark-edge" style={{ backgroundColor: slices[index] }}/><Text className="flex-1 text-sm font-medium text-muted" numberOfLines={2}>{fullLabel(point.label)}</Text><Text className="font-semibold text-foreground">{show(point.values[0]!)}</Text></View>)}</View>
      </> : timeline ? <>
        <View className="flex-row gap-3" accessibilityLiveRegion="polite">{series.map((name, index) => <View key={name} className="flex-1"><Text className="text-xs font-normal text-muted" numberOfLines={1}>{fullLabel(spot.label)}{series.length > 1 ? ` ${name}` : ''}</Text><Text className="font-semibold text-foreground" numberOfLines={1} adjustsFontSizeToFit>{show(spot.values[index]!)}</Text></View>)}</View>
        <Slide {...slide} count={groups} picked={Math.min(picked, groups - 1)} onPick={setPicked} label={spoken}>
          {type === 'line' ? <LineChart height={140} width={inner} initialSpacing={24} endSpacing={24} spacing={step} disableScroll={!long} scrollToEnd={long} scrollAnimation={false} showScrollIndicator={false}
            dataSet={series.map((_, index) => ({ data: points.map((point, at) => ({ value: scaled(point.values[index]!), ...(at % every === 0 ? { labelComponent: () => <View style={{ width: 48, marginLeft: (step - 48) / 2 }}><Text numberOfLines={1} style={[labelStyle, { textAlign: 'center' }]}>{shortLabel(point.label)}</Text></View> } : {}) })), color: fills[index]!.line, dataPointsColor: fills[index]!.line, thickness: 2, dataPointsRadius: 4 }))}
            focusEnabled unFocusOnPressOut={false} onFocus={(_: unknown, index: number) => setPicked(index)} hideYAxisText yAxisLabelWidth={0} yAxisThickness={0} xAxisThickness={1} xAxisColor={rest} hideRules noOfSections={3}/>
          : <BarChart {...split} width={inner} barWidth={bar} barBorderRadius={bar / 2} initialSpacing={4} endSpacing={4} spacing={gap} disableScroll={!scrolls} scrollToEnd={scrolls} scrollAnimation={false} showScrollIndicator={false}
            data={points.flatMap((point, at) => series.map((_, index) => ({ value: scaled(point.values[index]!), frontColor: fills[index]!.fill, barBorderColor: edge, barBorderWidth: 1, spacing: index === series.length - 1 ? gap : 3, onPress: () => setPicked(at),
              ...(index === 0 && at % every === 0 ? { label: shortLabel(point.label), labelWidth: 44, labelTextStyle: { ...labelStyle, transform: [{ translateX: (group - 44) / 2 * (point.values[0]! < 0 ? -1 : 1) }] } } : {}) })))}
            hideYAxisText yAxisLabelWidth={0} yAxisThickness={0} hideRules/>}
        </Slide>
      </> : points.map(point => <View key={point.label} className="gap-1.5">
        <Text className="text-sm font-medium text-foreground" numberOfLines={2}>{fullLabel(point.label)}</Text>
        {point.values.map((value, index) => <View key={series[index]} className="flex-row items-center gap-3">
          <View className="h-3 flex-1"><View className="h-3 rounded-full border border-mark-edge" style={{ width: `${Math.max(4, Math.abs(value) / most * 100)}%`, backgroundColor: value < 0 ? rest : fills[index]!.fill, opacity: value === 0 ? 0 : 1 }}/></View>
          <Text className="min-w-24 text-right text-sm font-semibold text-foreground">{show(value)}</Text>
        </View>)}
      </View>)}
    </Card.Body>
  </Card>;
}

/** Slide a finger anywhere over the chart to read each month: the bars themselves are too thin to aim at. Longer charts scroll, and are tapped instead. */
function Slide({ origin, size, count, touch, picked, onPick, label, children }: { origin: number; size: number; count: number; touch: boolean; picked: number; onPick: (index: number) => void; label: string; children: ReactNode }) {
  const pick = (event: GestureResponderEvent) => onPick(Math.max(0, Math.min(count - 1, Math.floor((event.nativeEvent.locationX - origin) / size))));
  return <View accessible accessibilityRole="image" accessibilityLabel={label}>
    {touch && <View className="absolute inset-y-0 rounded-2xl bg-background" style={{ left: origin + picked * size, width: size }}/>}
    <View pointerEvents={touch ? 'none' : 'auto'}>{children}</View>
    {touch && <View className="absolute inset-0" onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick}/>}
  </View>;
}
