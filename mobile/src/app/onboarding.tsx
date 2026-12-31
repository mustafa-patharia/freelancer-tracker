import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { router, type Href } from 'expo-router';
import { Button } from 'heroui-native';
import { Dropdown } from '../components/Dropdown';
import { Alert, Card } from '../components/surfaces';
import { BackHandler, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { Heading, Illustration } from '../components/Illustration';
import { CURRENCIES, CURRENCY_INFO, type Currency } from '../../../src/domain';
import { getHomeCurrency, HOME_CURRENCY_KEY } from '../../../src/data/repositories/settings';
import { FormScroll } from '../components/FormScroll';
import BusinessFields, { businessValues } from '../components/BusinessFields';
import { LogoCard } from '../components/LogoCard';
import { ModuleSwitches } from '../components/ModuleSwitches';
import { MODULES_KEY, readModulesOff } from '../lib/modules';
import { useAppData } from '../lib/app-data';
import { trimmedOrNull, useForm } from '../lib/form';
import { onboardingArt } from '../lib/art';
import { finishOnboarding } from '../lib/onboarding';

const FEATURES = [
  { title: 'Accounts and Cash', text: 'See every bank account and your cash, what you received, what you spent and what is left. Your records stay on this phone.', art: onboardingArt.welcome },
  { title: 'Clients and Projects', text: 'Clients, projects, services and the hours you log, all linked to each other.', art: onboardingArt.work },
  { title: 'Quotations and Invoices', text: 'Send quotations and invoices as PDFs in any of eight currencies, then record each payment with its receipt.', art: onboardingArt.invoices },
  { title: 'Expenses and Bills', text: 'Track business, project and personal expenses, and the bills you still have to pay.', art: onboardingArt.spending },
];
const STEPS = [
  { title: 'Business Details', text: 'These details appear at the top of your quotations and invoices. Every field is optional.' },
  { title: 'Invoice Details', text: 'Add what your clients need to pay you. Every field is optional.' },
  { title: 'Modules', text: 'Keep what your business uses. You can change this any time in Settings.' },
  { title: 'Setup Complete', text: 'Add a bank account or cash next, so payments and expenses have somewhere to land.' },
];
const SCREENS = FEATURES.length + STEPS.length;

export default function Onboarding() {
  const data = useAppData(), { db, repos } = data;
  const { width } = useWindowDimensions();
  // One counter for the whole flow: the feature tour first, then the setup steps.
  const [screen, setScreen] = useState(0);
  const tour = useRef<ComponentRef<typeof ScrollView>>(null), page = useRef<KeyboardAwareScrollViewRef>(null);
  const touring = screen < FEATURES.length, step = screen - FEATURES.length;
  const form = useForm<Record<string, string>>({ ...businessValues(repos.settings.getAll()), business_logo: repos.settings.get('business_logo') ?? '', [MODULES_KEY]: repos.settings.get(MODULES_KEY) ?? '', currency: getHomeCurrency(db) });
  const business = form.values as ReturnType<typeof businessValues> & { currency: string };
  const currencies = CURRENCIES.map(value => ({ value, label: CURRENCY_INFO[value].symbol + ' ' + value }));
  const goTo = (next: number) => {
    setScreen(next);
    if (next < FEATURES.length) tour.current?.scrollTo({ x: next * width, animated: touring });
  };

  useEffect(() => {
    page.current?.scrollTo({ y: 0, animated: false });
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 0) return false;
      setScreen(screen - 1);
      if (screen <= FEATURES.length) tour.current?.scrollTo({ x: (screen - 1) * width, animated: true });
      return true;
    });
    return () => subscription.remove();
  }, [screen, width]);

  const leave = (next?: Href) => {
    finishOnboarding(data);
    router.replace('/(tabs)');
    if (next) router.push(next);
  };
  const saveAndContinue = () => form.submit(async () => {
    const { currency, ...details } = form.values;
    await repos.settings.setMany({ ...trimmedOrNull(details), [HOME_CURRENCY_KEY]: currency as Currency });
    setScreen(screen + 1);
  });

  return <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
    <View className="flex-row items-center justify-between px-4 h-14">
      <View className="flex-row gap-2" accessible accessibilityRole="progressbar" accessibilityLabel={`Screen ${screen + 1} of ${SCREENS}`}>
        {Array.from({ length: SCREENS }, (_, index) => <View key={index} className={'h-2 rounded-full ' + (index === screen ? 'w-6 bg-accent' : index < screen ? 'w-2 bg-accent' : 'w-2 bg-silver-600 dark:bg-ink-300')}/>)}
      </View>
      {screen < SCREENS - 1 && <Button variant="ghost" size="sm" isDisabled={form.busy} onPress={() => leave()}>Skip Setup</Button>}
    </View>
    {touring ? <>
      <ScrollView ref={tour} horizontal pagingEnabled showsHorizontalScrollIndicator={false} className="flex-1" contentOffset={{ x: screen * width, y: 0 }}
        onMomentumScrollEnd={event => setScreen(Math.round(event.nativeEvent.contentOffset.x / width))}>
        {FEATURES.map(({ title, text, art }, index) => <ScrollView key={title} style={{ width }} contentContainerClassName="grow p-4 gap-6" showsVerticalScrollIndicator={false}
          accessibilityElementsHidden={index !== screen} importantForAccessibility={index === screen ? 'auto' : 'no-hide-descendants'}>
          <Illustration xml={art.xml}/>
          <Heading title={title} text={text}/>
        </ScrollView>)}
      </ScrollView>
      <View className="gap-3 p-4">
        <Button size="lg" onPress={() => goTo(screen + 1)}>{screen === FEATURES.length - 1 ? 'Set Up My Business' : 'Next'}</Button>
        <Button variant="ghost" onPress={() => leave('/backup')}>Restore a Backup</Button>
      </View>
    </> : <FormScroll ref={page} className="flex-1" contentContainerClassName="grow p-4 gap-4" showsVerticalScrollIndicator={false}>
      {step === 3 && <Illustration xml={onboardingArt.ready.xml}/>}
      <Heading {...STEPS[step]}/>
      {step === 0 && <LogoCard title="Business Logo" name={business.name} logo={form.values.business_logo ?? ''} onChange={logo => form.change('business_logo', logo)} form={form}/>}
      {step === 0 && <Card><Card.Body className="gap-4"><BusinessFields keys={['name', 'professional_title', 'billing_email', 'phone', 'website']} values={business} onChange={form.change}/></Card.Body></Card>}
      {step === 1 && <Card><Card.Body className="gap-4">
        <Dropdown label="Default Currency" options={currencies} value={business.currency} onChange={value => form.change('currency', value)}/>
        <BusinessFields keys={['billing_address', 'tax_id_label', 'tax_id', 'upi_id']} values={business} onChange={form.change}/>
      </Card.Body></Card>}
      {step === 2 && <ModuleSwitches off={readModulesOff(form.values[MODULES_KEY])} onChange={off => form.change(MODULES_KEY, off.join(','))}/>}
      {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
      <View className="gap-3 mt-auto">
        {step < 3
          ? <><Button size="lg" isDisabled={form.busy} onPress={() => void saveAndContinue()}>Continue</Button><Button variant="ghost" isDisabled={form.busy} onPress={() => goTo(screen - 1)}>Back</Button></>
          : <><Button size="lg" onPress={() => leave('/bank')}>Add an Account</Button><Button variant="ghost" onPress={() => leave()}>Go to Home</Button></>}
      </View>
    </FormScroll>}
  </SafeAreaView>;
}
