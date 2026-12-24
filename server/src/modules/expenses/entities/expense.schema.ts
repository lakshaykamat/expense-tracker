import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ExpenseDocument = Expense & Document;

@Schema({ timestamps: true })
export class Expense {
  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  amount: number;

  @Prop({ required: false })
  description?: string;

  @Prop({ required: false })
  category?: string;

  @Prop({ required: false, enum: ['web', 'mobile_manual', 'mobile_sms', 'mobile_upi_phonepe'] })
  source?: 'web' | 'mobile_manual' | 'mobile_sms' | 'mobile_upi_phonepe';

  @Prop({ required: true })
  date: Date;

  @Prop({ required: true })
  userId: Types.ObjectId;

  @Prop({ required: false })
  clientMutationId?: string;

  _id: Types.ObjectId;
}

export const ExpenseSchema = SchemaFactory.createForClass(Expense);

ExpenseSchema.index({ userId: 1, date: -1 });
ExpenseSchema.index({ userId: 1, date: -1, category: 1 });
ExpenseSchema.index(
  { userId: 1, clientMutationId: 1 },
  { unique: true, partialFilterExpression: { clientMutationId: { $type: 'string' } } },
);
