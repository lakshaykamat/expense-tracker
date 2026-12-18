import { useColorScheme } from 'react-native';

import { darkColors, lightColors } from '@/theme/colors';

export function useAppColors() {
  return useColorScheme() === 'dark' ? darkColors : lightColors;
}
