import { Controller, Get } from '@nestjs/common';

function versionCode(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

@Controller('mobile-version')
export class MobileVersionController {
  @Get('android')
  android() {
    const latestVersionCode = Math.max(versionCode(process.env.ANDROID_LATEST_VERSION_CODE, 6), 6);
    return {
      latestVersionCode,
      updateUrl: process.env.ANDROID_UPDATE_URL || 'https://github.com/lakshaykamat/expense-tracker/releases/latest',
    };
  }
}
