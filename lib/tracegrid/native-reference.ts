import { nativeDoctrineRows } from './native-doctrine';
import { nativeWegRows } from './native-weg';

/** Offline reference rows the Mission Tool Map seeds beside connected servers. */
export function nativeReferenceRows() {
  return [...nativeWegRows(), ...nativeDoctrineRows()];
}
