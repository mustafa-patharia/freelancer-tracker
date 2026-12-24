import type { ReactNode } from 'react';
import { Separator } from 'heroui-native';
import { Text, View } from 'react-native';
import { hideFigures, useAmountsHidden } from '../lib/privacy';

const ROW = /^- ([^:]{1,60}): (.{1,40})$/, LEAD = 140;

/** An answer set for reading: the answer itself large, then its charts, then the rest. "- Name: value" lines become rows. */
export function Answer({ text, children }: { text: string; children: ReactNode }) {
  const hidden = useAmountsHidden(), blocks = (hidden ? hideFigures(text) : text).split(/\n\s*\n/).flatMap(block => split(block.trim()));
  const lead = blocks[0] && !blocks[0].startsWith('- ') && blocks[0].length <= LEAD ? blocks.shift() : undefined;
  return <View className="gap-5" accessibilityLiveRegion="polite">
    {!!lead && <Text selectable={!hidden} className="font-display text-2xl text-foreground">{lead}</Text>}
    {children}
    {blocks.map((block, at) => {
      const lines = block.split('\n'), rows = lines.map(line => ROW.exec(line));
      if (rows.every(Boolean)) return <View key={at}>{rows.map((row, index) => <View key={index}>{index > 0 && <Separator/>}<View className="flex-row justify-between gap-4 py-3"><Text className="shrink font-normal text-base text-muted">{row![1]}</Text><Text selectable={!hidden} className="shrink text-right font-semibold text-base text-foreground">{row![2]}</Text></View></View>)}</View>;
      return <Text key={at} selectable={!hidden} className="font-normal text-base text-foreground">{block}</Text>;
    })}
  </View>;
}

/** A list may follow its sentence without an empty line between them. */
function split(block: string): string[] {
  const start = block.split('\n').findIndex(line => line.startsWith('- '));
  if (start < 1) return block ? [block] : [];
  const lines = block.split('\n');
  return [lines.slice(0, start).join('\n'), lines.slice(start).join('\n')];
}
