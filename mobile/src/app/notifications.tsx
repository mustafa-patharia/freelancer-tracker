import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Button, PressableFeedback, Separator, Switch } from 'heroui-native';
import { Linking, View } from 'react-native';
import { ListScreen } from '../components/ListScreen';
import { Rows, SwitchRow } from '../components/Rows';
import { Section } from '../components/Section';
import { Alert, ListGroup } from '../components/surfaces';
import { Text } from '../components/Text';
import { readReminders, reminderChoice, REMINDERS, REMINDERS_KEY, reminderShown, type ReminderSettings } from '../../../src/reminders';
import { useAppData, useLiveData } from '../lib/app-data';
import { useModules } from '../lib/modules';
import { askToRemind, canRemind, remindersAllowed } from '../lib/notifications';
import { whenLine } from '../lib/reminder-times';

const GROUPS = [...new Set(REMINDERS.map(item => item.group))];

/** One main switch, then each reminder with its own. Its name opens when it comes. */
export default function NotificationsScreen() {
  const { repos } = useAppData(), modules = useModules(), settings = readReminders(repos.settings.get(REMINDERS_KEY));
  useLiveData();
  const [blocked, setBlocked] = useState(false), { on } = settings;
  useEffect(() => { if (on && canRemind) void remindersAllowed().then(allowed => setBlocked(!allowed), () => undefined); }, [on]);
  const save = (next: ReminderSettings) => repos.settings.set(REMINDERS_KEY, JSON.stringify(next));
  const turn = async (next: boolean) => {
    if (next && canRemind && !await askToRemind().catch(() => false)) { setBlocked(true); return; }
    setBlocked(false); save({ ...settings, on: next });
  };
  return <ListScreen>
    <Rows><SwitchRow label="Reminders" on={on} onChange={next => void turn(next)}/></Rows>
    {!canRemind && <Alert><Alert.Indicator/><Alert.Content><Alert.Description>Reminders come on a phone. This preview only shows the choices.</Alert.Description></Alert.Content></Alert>}
    {blocked && <Alert status="warning"><Alert.Indicator/><Alert.Content><Alert.Title>Notifications Blocked</Alert.Title><Alert.Description>Allow notifications for this app in your phone’s settings, then turn reminders on.</Alert.Description><Button size="sm" variant="ghost" className="mt-3" onPress={() => void Linking.openSettings()}>Open Phone Settings</Button></Alert.Content></Alert>}
    {on && GROUPS.map(group => {
      const shown = REMINDERS.filter(item => item.group === group && reminderShown(item, modules));
      return shown.length > 0 && <Section key={group} title={group}><ListGroup>{shown.map((item, index) => {
        const choice = reminderChoice(item, settings);
        return <View key={item.key}>{index > 0 && <Separator className="mx-4"/>}
          <View className="min-h-16 flex-row items-center gap-4 pr-4">
            <PressableFeedback accessibilityRole="button" accessibilityHint="Changes when it comes" className="flex-1 min-h-16 justify-center pl-4 py-2" onPress={() => router.push({ pathname: '/notification', params: { name: item.key } })}>
              <Text className="font-medium text-base text-foreground">{item.title}</Text>
              <Text className="font-normal text-sm text-muted">{whenLine(item, choice)}</Text>
            </PressableFeedback>
            <Switch hitSlop={10} accessibilityLabel={item.title} isSelected={choice.on} onSelectedChange={next => save({ ...settings, items: { ...settings.items, [item.key]: { ...settings.items[item.key], on: next } } })}/>
          </View></View>;
      })}</ListGroup></Section>;
    })}
  </ListScreen>;
}
