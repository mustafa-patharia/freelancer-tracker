import { Row, Text } from '@expo/ui/jetpack-compose';
import { background, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

const QuickAdd = () => {
  'widget';
  return (
    <Row verticalAlignment="center" modifiers={[
      fillMaxSize(), background('#B1FA63'), paddingAll(14),
      openURL('freelancertracker-mobile:///quick-add'),
    ]}>
      <Text color="#243837" style={{ fontSize: 16, fontWeight: 'bold' }}>+ Quick Add</Text>
    </Row>
  );
};

export default createWidget('QuickAdd', QuickAdd);
