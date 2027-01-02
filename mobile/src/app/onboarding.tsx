import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { router, type Href } from 'expo-router';
import { Button } from 'heroui-native';
import { Dropdown } from '../components/Dropdown';
import { Alert, Card } from '../components/surfaces';
import { BackHandler, ScrollView, useWindowDimensions, View } from 'react-native';
import { FormMotion } from '../components/FormMotion';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { Heading, Illustration } from '../components/Illustration';
import { CURRENCIES, CURRENCY_INFO, type Currency } from '../../../src/domain';
import { getHomeCurrency, HOME_CURRENCY_KEY } from '../../../src/data/repositories/settings';
import { FormScroll } from '../components/FormScroll';
import BusinessFields, { businessValues } from '../components/BusinessFields';
import { LogoCard } from '../components/LogoCard';
import { ModuleSwitches } from '../components/ModuleSwitches';
import { applyModuleOverrides, defaultOffering, MODULES_KEY, moduleOverrides, OFFERINGS, readModulesOff, recommendModules } from '../lib/module-preferences';
import { useAppData } from '../lib/app-data';
import { trimmedOrNull, useForm } from '../lib/form';
import { onboardingArt } from '../lib/art';
import { finishOnboarding } from '../lib/onboarding';

const FEATURES = [
  { title: 'Accounts and Cash', text: 'See what came in, what went out, and what’s left in each account.', art: onboardingArt.welcome, tone: 'sage' },
  { title: 'Customers and Work', text: 'Track projects, catalog items and orders in one place, on your own or with a small team.', art: onboardingArt.work, tone: 'orange' },
  { title: 'Quotations and Invoices', text: 'Bill for products, fixed-price work or hours. Share invoices and payment receipts as PDFs.', art: onboardingArt.invoices, tone: 'lime' },
  { title: 'Expenses and Bills', text: 'Track business, project and personal expenses, and the bills you still have to pay.', art: onboardingArt.spending, tone: 'orange' },
] as const;
const STEPS = [
  { title: 'How You Work', text: 'Tell us what you sell so we can suggest the tools you’ll use.', art: onboardingArt.work, tone: 'lime' },
  { title: 'Business Details', text: 'Add the name and contact details customers should see.', art: onboardingArt.profile, tone: 'lime' },
  { title: 'Invoice Details', text: 'Add your billing information and default currency.', art: onboardingArt.billing, tone: 'sage' },
  { title: 'Your Tools', text: 'We’ve switched on suggested modules. Change any of them now or later in Settings.', art: onboardingArt.modules, tone: 'orange' },
  { title: 'Setup Complete', text: 'Add a bank or cash account to record payments and expenses.', art: onboardingArt.ready, tone: 'lime' },
] as const;
const SCREENS = FEATURES.length + STEPS.length;

export default function Onboarding() {
  const data = useAppData(), { db, repos } = data;
  const { width } = useWindowDimensions();
  // One counter for the whole flow: the feature tour first, then the setup steps.
  const [screen, setScreen] = useState(0);
  const tour = useRef<ComponentRef<typeof ScrollView>>(null), page = useRef<KeyboardAwareScrollViewRef>(null);
  const touring = screen < FEATURES.length, step = screen - FEATURES.length;
  const form = useForm<Record<string, string>>({ ...businessValues(repos.settings.getAll()), business_logo: repos.settings.get('business_logo') ?? '',
    business_offerings: repos.settings.get('business_offerings') ?? '', currency: getHomeCurrency(db) });
  const business = form.values as ReturnType<typeof businessValues> & { currency: string };
  const offering = form.values.business_offerings || defaultOffering(business.business_type);
  const recommended = recommendModules(business.business_type, offering);
  const [overrides, setOverrides] = useState(() => {
    const saved = repos.settings.get(MODULES_KEY);
    return saved == null ? {} : moduleOverrides(recommended, readModulesOff(saved));
  });
  const modulesOff = applyModuleOverrides(recommended, overrides);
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
    if (step === 3) {
      await repos.settings.setMany({
        ...trimmedOrNull({ ...details, business_offerings: offering }),
        [HOME_CURRENCY_KEY]: currency as Currency,
        [MODULES_KEY]: modulesOff.join(',') || null,
      });
    }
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
        {FEATURES.map(({ title, text, art, tone }, index) => <ScrollView key={title} style={{ width }} contentContainerClassName="grow p-4 gap-6" showsVerticalScrollIndicator={false}
          accessibilityElementsHidden={index !== screen} importantForAccessibility={index === screen ? 'auto' : 'no-hide-descendants'}>
          <Illustration xml={art.xml} tone={tone}/>
          <Heading title={title} text={text}/>
        </ScrollView>)}
      </ScrollView>
      <View className="gap-3 p-4">
        <Button size="lg" onPress={() => goTo(screen + 1)}>{screen === FEATURES.length - 1 ? 'Set Up My Business' : 'Next'}</Button>
        {screen === 0 && <Button variant="ghost" onPress={() => leave('/backup')}>Restore a Backup</Button>}
      </View>
    </> : <FormScroll ref={page} className="flex-1" contentContainerClassName="grow p-4 gap-4" showsVerticalScrollIndicator={false}>
      <FormMotion key={step}><View className="flex-row gap-4 items-center">
        <View className="flex-1"><Heading {...STEPS[step]}/></View>
        <Illustration xml={STEPS[step]!.art.xml} tone={STEPS[step]!.tone} compact/>
      </View></FormMotion>
      {step === 0 && <Card><Card.Body className="gap-4">
        <BusinessFields keys={['business_type']} values={business} onChange={form.change}/>
        <Dropdown label="What Do You Sell?" options={OFFERINGS} value={offering} onChange={value => form.change('business_offerings', value)}/>
        <BusinessFields keys={['team_size']} values={business} onChange={form.change}/>
      </Card.Body></Card>}
      {step === 1 && <LogoCard owner="Business" logo={form.values.business_logo ?? ''} onChange={logo => form.change('business_logo', logo)} form={form}>
        <BusinessFields keys={['name']} values={business} onChange={form.change}/>
      </LogoCard>}
      {step === 1 && <Card><Card.Body className="gap-4"><BusinessFields keys={['professional_title', 'billing_email', 'phone', 'website']} values={business} onChange={form.change}/></Card.Body></Card>}
      {step === 2 && <Card><Card.Body className="gap-4">
        <Dropdown label="Default Currency" options={currencies} value={business.currency} onChange={value => form.change('currency', value)}/>
        <BusinessFields keys={['billing_address', 'tax_id_label', 'tax_id', 'upi_id']} values={business} onChange={form.change}/>
      </Card.Body></Card>}
      {step === 3 && <ModuleSwitches off={modulesOff} onChange={off => setOverrides(moduleOverrides(recommended, off))}/>}
      {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
      <View className="gap-3 mt-auto">
        {step < STEPS.length - 1
          ? <><Button size="lg" isDisabled={form.busy} onPress={() => void saveAndContinue()}>Continue</Button><Button variant="ghost" isDisabled={form.busy} onPress={() => goTo(screen - 1)}>Back</Button></>
          : <><Button size="lg" onPress={() => leave('/bank')}>Add an Account</Button><Button variant="ghost" onPress={() => leave()}>Go to Home</Button></>}
      </View>
    </FormScroll>}
  </SafeAreaView>;
}
