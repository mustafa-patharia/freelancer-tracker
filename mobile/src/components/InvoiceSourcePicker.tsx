import { useState } from 'react';
import { Button, Dialog, SearchField } from 'heroui-native';
import { FlatList, useWindowDimensions } from 'react-native';
import { Panel } from './Panel';
import { SearchInput } from './inputs';
import { ListGroup } from './surfaces';
import { Text } from './Text';

export type InvoiceSource = { id: string; name: string; detail: string };

export function InvoiceSourcePicker({ source, options, onPick, onClose }: {
  source: 'Project' | 'Service';
  options: readonly InvoiceSource[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const { height } = useWindowDimensions();
  const optionsShown = options.filter(item => `${item.name} ${item.detail}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Panel open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Title className="font-display text-xl">Add {source}</Dialog.Title>
    <SearchField value={query} onChange={setQuery}><SearchField.Group><SearchField.SearchIcon/>
      <SearchInput placeholder={`Search ${source.toLowerCase()}s`}/><SearchField.ClearButton/>
    </SearchField.Group></SearchField>
    <FlatList data={optionsShown} keyExtractor={item => item.id} style={{ flexGrow: 0, maxHeight: height * 0.45 }}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={<Text className="p-3 text-muted">{query ? 'No matches.' : `No billable ${source.toLowerCase()}s for this customer and currency.`}</Text>}
      renderItem={({ item }) => <ListGroup.Item accessibilityRole="button" className="min-h-14"
        onPress={() => { onPick(item.id); onClose(); }}>
        <ListGroup.ItemContent><ListGroup.ItemTitle>{item.name}</ListGroup.ItemTitle>
          <ListGroup.ItemDescription>{item.detail}</ListGroup.ItemDescription></ListGroup.ItemContent>
        <ListGroup.ItemSuffix/>
      </ListGroup.Item>}/>
    <Button variant="ghost" onPress={onClose}>Cancel</Button>
  </Panel>;
}
