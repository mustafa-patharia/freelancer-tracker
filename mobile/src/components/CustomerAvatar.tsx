import { Avatar } from 'heroui-native';

/** A customer's initials. Their logo is only on documents. */
export function CustomerAvatar({
  name, size = 'sm', className = 'bg-tint-violet', textClassName = 'text-on-violet',
}: {
  name: string;
  size?: 'sm' | 'lg';
  className?: string;
  textClassName?: string;
}) {
  const words = name.trim().split(/\s+/);
  const initials = (words.length === 1
    ? Array.from(words[0] ?? '').slice(0, 2)
    : words.slice(0, 2).map(word => Array.from(word)[0])
  ).join('').toLocaleUpperCase();

  return <Avatar size={size} className={className}>
    <Avatar.Fallback className={textClassName}>{initials || '?'}</Avatar.Fallback>
  </Avatar>;
}
