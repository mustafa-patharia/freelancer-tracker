import { Column, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

const InvoicesToCollect = ({ summary }: { summary: string }) => {
  'widget';
  return (
    <Column verticalArrangement={{ spacedBy: 5 }} modifiers={[
      fillMaxSize(), background('#FE7733'), paddingAll(14),
      openURL('freelancertracker-mobile:///widget-invoices'),
    ]}>
      <Text color="#243837" style={{ fontSize: 14, fontWeight: 'bold' }}>To Collect</Text>
      <Text color="#243837" style={{ fontSize: 16 }} maxLines={3}>{summary}</Text>
    </Column>
  );
};

export default createWidget('InvoicesToCollect', InvoicesToCollect, { summary: 'Open Toucan' });
