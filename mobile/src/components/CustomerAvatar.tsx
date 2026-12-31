import { Avatar } from 'heroui-native';

export function CustomerAvatar({
  name, logo, size = 'sm', className = 'bg-tint-violet', textClassName = 'text-on-violet',
}: {
  name: string;
  logo?: string | null;
  size?: 'sm' | 'lg';
  className?: string;
  textClassName?: string;
}) {
  const words = name.trim().split(/\s+/);
  const initials = (words.length === 1
    ? Array.from(words[0] ?? '').slice(0, 2)
    : words.slice(0, 2).map(word => Array.from(word)[0])
  ).join('').toLocaleUpperCase();

  return <Avatar key={logo ?? 'initials'} size={size} className={className}>
    {!!logo && <Avatar.Image source={{ uri: logo }} resizeMode="contain" />}
    <Avatar.Fallback className={textClassName}>{initials || '?'}</Avatar.Fallback>
  </Avatar>;
}
