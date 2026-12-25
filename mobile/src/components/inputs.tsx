import type { ComponentProps } from 'react';
import { Input as HeroInput, InputGroup, SearchField, TextArea as HeroTextArea } from 'heroui-native';

// The same border as dropdowns and date boxes; the library leaves text boxes without one on Android.
const border = 'android:border android:border-field-border android:focus:border-focus';
const boxed = (className?: string) => className ? `${border} ${className}` : border;

// Use these for every text box: a cursor in the text's own strength, and a highlight so selected text stays readable.
const typing = { cursorColorClassName: 'accent-focus', selectionHandleColorClassName: 'accent-focus', selectionColorClassName: 'accent-selection' };

export const Input = (props: ComponentProps<typeof HeroInput>) => <HeroInput {...typing} {...props} className={boxed(props.className)}/>;
export const TextArea = (props: ComponentProps<typeof HeroTextArea>) => <HeroTextArea {...typing} {...props} className={boxed(props.className)}/>;
export const GroupInput = (props: ComponentProps<typeof InputGroup.Input>) => <InputGroup.Input {...typing} {...props} className={boxed(props.className)}/>;
export const SearchInput = (props: ComponentProps<typeof SearchField.Input>) => <SearchField.Input {...typing} {...props} className={boxed(props.className)}/>;
