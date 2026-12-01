import { type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { productionGardenEnabled } from '@spartan-g/shared-services/src/config/garden-backend';
import { installProductionGardenBackend } from './productionGardenBackend';
import { V1_FEATURES } from '../config/v1-features';
export function GardenBackendBoundary({ children }: { children: ReactNode }) {
  if (!V1_FEATURES.garden || !productionGardenEnabled) return <>{children}</>;
  try { installProductionGardenBackend(); }
  catch { return <View><Text>Garden configuration unavailable. Restart with an approved application build.</Text></View>; }
  return <>{children}</>;
}
