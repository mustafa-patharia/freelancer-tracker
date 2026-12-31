import { Column, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

const AccountBalances = ({ summary }: { summary: string }) => {
  'widget';
  return (
    <Column verticalArrangement={{ spacedBy: 5 }} modifiers={[
      fillMaxSize(), background('#243837'), paddingAll(14),
      openURL('freelancertracker-mobile:///banks'),
    ]}>
      <Text color="#B1FA63" style={{ fontSize: 14, fontWeight: 'bold' }}>Account Balances</Text>
      <Text color="#FFFFFF" style={{ fontSize: 16 }} maxLines={3}>{summary}</Text>
    </Column>
  );
};

export default createWidget('AccountBalances', AccountBalances, { summary: 'Open Toucan' });
