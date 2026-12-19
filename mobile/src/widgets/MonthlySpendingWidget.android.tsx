import { Column, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import { initialMonthlySpendingWidgetProps, type MonthlySpendingWidgetProps } from './types';

const MonthlySpendingWidgetView = (props: MonthlySpendingWidgetProps) => {
  'widget';

  return (
    <Column
      verticalArrangement={{ spacedBy: 5 }}
      modifiers={[
        background('#F8F7F2'),
        cornerRadius(22),
        fillMaxSize(),
        paddingAll(16),
      ]}
    >
      <Text color="#77736B" style={{ fontSize: 11, fontWeight: '600', letterSpacing: 0.5 }}>
        MONTHLY SPENDING
      </Text>
      <Text style={{ fontSize: 26, fontWeight: '700' }}>{props.amount}</Text>
      <Text color="#77736B" style={{ fontSize: 12 }} maxLines={1} overflow="ellipsis">
        {props.period}
      </Text>
    </Column>
  );
};

export default createWidget(
  'MonthlySpendingWidget',
  MonthlySpendingWidgetView,
  initialMonthlySpendingWidgetProps,
);
