import { PlatformColor } from 'react-native';
import { Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, padding } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import { initialMonthlySpendingWidgetProps, type MonthlySpendingWidgetProps } from './types';

const MonthlySpendingWidgetView = (
  props: MonthlySpendingWidgetProps,
  environment: WidgetEnvironment,
) => {
  'widget';

  const amountSize = environment.widgetFamily === 'systemSmall' ? 24 : 32;

  return (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={[
        containerBackground(PlatformColor('systemBackground'), 'widget'),
        padding({ all: 16 }),
      ]}
    >
      <Text
        modifiers={[
          font({ size: 11, weight: 'semibold' }),
          foregroundStyle(PlatformColor('secondaryLabel')),
        ]}
      >
        MONTHLY SPENDING
      </Text>
      <Text modifiers={[font({ size: amountSize, weight: 'bold' })]}>{props.amount}</Text>
      <Text
        modifiers={[
          font({ size: 12 }),
          foregroundStyle(PlatformColor('secondaryLabel')),
        ]}
      >
        {props.period}
      </Text>
    </VStack>
  );
};

export default createWidget(
  'MonthlySpendingWidget',
  MonthlySpendingWidgetView,
  initialMonthlySpendingWidgetProps,
);
