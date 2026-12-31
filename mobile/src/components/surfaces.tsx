import { useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { getSvgPath } from 'figma-squircle';
import { Alert as BaseAlert, Card as BaseCard, ListGroup as BaseListGroup, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { useCSSVariable, useResolveClassNames } from 'uniwind';

/** Cards, lists and alerts with smooth Mac corners. Import them from here, not from heroui-native.
 * Android draws only plain round corners, so the shape is drawn behind the content instead. */
const RADIUS = 32;

type Shape = {
  className?: string;
  /** A pattern resting in the bottom right corner, cut to the shape. */
  art?: string;
  /** For a coloured header inside a card: only the top corners are rounded. */
  top?: boolean;
};
export function Squircle({ className = '', art, top }: Shape) {
  const surface = String(useThemeColor('surface')), fill = String(useResolveClassNames(className).backgroundColor ?? surface), edge = String(useCSSVariable('--color-card-edge'));
  const id = useId().replace(/\W/g, ''), box = useRef<ComponentRef<typeof View>>(null), [size, setSize] = useState({ width: 0, height: 0 });
  const fit = (width: number, height: number) => setSize(last => last.width === width && last.height === height ? last : { width, height });
  // Measured before the first frame, so a card never flashes without its background.
  useLayoutEffect(() => { box.current?.measure((_x, _y, width, height) => fit(width, height)); }, []);
  const { width, height } = size;
  const xml = useMemo(() => art && width > 1 && height > 1 ? drawSquircle({ width, height, fill, edge, art, top, id }) : null, [width, height, fill, edge, art, top, id]);
  return <View ref={box} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden className="absolute inset-0" onLayout={({ nativeEvent: { layout } }) => fit(layout.width, layout.height)}>
    {xml ? <SvgXml xml={xml} width={width} height={height}/> : !art && width > 1 && height > 1 && <Svg width={width} height={height}>
      <Path x={0.5} y={0.5} d={outline(width, height, top)} fill={fill} stroke={top ? undefined : edge} strokeWidth={top ? undefined : 1}/>
    </Svg>}
  </View>;
}

/** Half a point inside, so the outline is not cut off. A short card gets smaller corners, or its ends would turn into plain half circles.
 * Many cards share a size, so each outline is worked out once. */
const outlines = new Map<string, string>();
function outline(width: number, height: number, top?: boolean) {
  const key = `${width} ${height} ${top ? 1 : 0}`, known = outlines.get(key);
  if (known) return known;
  const path = getSvgPath({ width: width - 1, height: height - (top ? 0.5 : 1), cornerRadius: top ? RADIUS : Math.min(RADIUS, height / 3), cornerSmoothing: 1,
    ...(top ? { bottomLeftCornerRadius: 0, bottomRightCornerRadius: 0 } : {}) });
  if (outlines.size > 300) outlines.clear();
  outlines.set(key, path);
  return path;
}

function drawSquircle({ width, height, fill, edge, art, top, id }: { width: number; height: number; fill: string; edge: string; art: string; top?: boolean; id: string }) {
  const shape = `<path transform="translate(0.5 0.5)" d="${outline(width, height, top)}"`;
  const [, , artWidth = 1, artHeight = 1] = (art.match(/viewBox="([^"]+)"/)?.[1] ?? '').split(' ').map(Number);
  const scale = Math.min(width * 0.85 / artWidth, height / artHeight);
  const pattern = `<defs><clipPath id="${id}">${shape}/></clipPath></defs><g clip-path="url(#${id})"><g transform="translate(${width - artWidth * scale} ${height - artHeight * scale}) scale(${scale})">${art.replace(/^\s*<svg[^>]*>|<\/svg>\s*$/g, '')}</g></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${shape} fill="${fill}"${top ? '' : ` stroke="${edge}" stroke-width="1"`}/>${pattern}</svg>`;
}
/** The drawn shape is the edge. The library would also cut the content to round corners, which do not match it. */
const bare = { backgroundColor: 'transparent', overflow: 'visible' } as const;
/** The library's own outline follows the round corners, so it goes. */
const flat = (className = '') => className + ' shadow-none';

function CardRoot({ className, style, art, ...props }: ComponentProps<typeof BaseCard> & Pick<Shape, 'art'>) {
  return <BaseCard {...props} className={flat(className)} style={[style, bare]} background={<Squircle className={className} art={art}/>}/>;
}
export const Card = Object.assign(CardRoot, { Header: BaseCard.Header, Body: BaseCard.Body, Footer: BaseCard.Footer, Title: BaseCard.Title, Description: BaseCard.Description });

/** Its rows have their own 16 of padding. The library adds another 16 around them, which put them out of line with every card. */
function ListGroupRoot({ className, style, children, ...props }: ComponentProps<typeof BaseListGroup>) {
  return <BaseListGroup {...props} className={flat('p-0 ' + (className ?? ''))} style={[style, bare]}><Squircle className={className}/>{children}</BaseListGroup>;
}
/** Without content it is an arrow, whose drawing has 5 of empty space at its end. */
const ListGroupSuffix = (props: ComponentProps<typeof BaseListGroup.ItemSuffix>) => <BaseListGroup.ItemSuffix {...props} className={(props.children == null ? '-mr-[5px] ' : '') + (props.className ?? '')}/>;
export const ListGroup = Object.assign(ListGroupRoot, { Item: BaseListGroup.Item, ItemPrefix: BaseListGroup.ItemPrefix, ItemContent: BaseListGroup.ItemContent, ItemTitle: BaseListGroup.ItemTitle, ItemDescription: BaseListGroup.ItemDescription, ItemSuffix: ListGroupSuffix });

/** 16 inside, as in a card. The library has 12. */
function AlertRoot({ className, style, ...props }: ComponentProps<typeof BaseAlert>) {
  return <BaseAlert {...props} className={flat('p-4 ' + (className ?? ''))} style={[style, bare]} background={<Squircle className={className}/>}/>;
}
export const Alert = Object.assign(AlertRoot, { Indicator: BaseAlert.Indicator, Content: BaseAlert.Content, Title: BaseAlert.Title, Description: BaseAlert.Description });
