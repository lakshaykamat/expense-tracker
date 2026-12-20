import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { BudgetsModule } from './budgets/budgets.module';
import { EmailModule } from './email/email.module';
import { HealthController } from './health/health.controller';
import { MobileVersionController } from './mobile-version/mobile-version.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    MongooseModule.forRoot(process.env.MONGODB_URI || 'mongodb://localhost:27017/expense-tracker'),
    AuthModule,
    UsersModule,
    ExpensesModule,
    BudgetsModule,
    EmailModule,
  ],
  controllers: [HealthController, MobileVersionController],
})
export class AppModule {}
