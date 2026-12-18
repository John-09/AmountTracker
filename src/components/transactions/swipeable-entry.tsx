import { useRef } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { EntryRow } from '@/components/entries/entry-row';
import { Button } from '@/components/ui/button';
import { useAppTheme } from '@/theme/use-app-theme';
import type { LedgerEntry } from '@/types';

export function SwipeableEntry({ entry, showDate, onEdit, onDuplicate, onDelete, onOpen }: {
  entry: LedgerEntry;
  showDate: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onOpen: (row: SwipeableMethods) => void;
}) {
  const { colors } = useAppTheme();
  const swipeable = useRef<SwipeableMethods>(null);
  const run = (action: () => void) => {
    swipeable.current?.close();
    action();
  };
  return (
    <Swipeable ref={swipeable} friction={2} overshootRight={false} dragOffsetFromRightEdge={20}
      onSwipeableWillOpen={() => { if (swipeable.current) onOpen(swipeable.current); }}
      renderRightActions={() => (
        <View style={[styles.actions, { backgroundColor: colors.surfaceMuted }]}>
          <Button compact variant="text" onPress={() => run(onEdit)}>Edit</Button>
          <Button compact variant="text" onPress={() => run(onDuplicate)}>Duplicate</Button>
          <Button compact variant="danger" onPress={() => run(onDelete)}>Delete</Button>
        </View>
      )}>
      <EntryRow entry={entry} showDate={showDate} onPress={() => run(onEdit)}
        onLongPress={() => Alert.alert('Transaction actions', undefined, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Duplicate', onPress: () => run(onDuplicate) },
          { text: 'Delete', style: 'destructive', onPress: () => run(onDelete) },
        ])} />
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
});
