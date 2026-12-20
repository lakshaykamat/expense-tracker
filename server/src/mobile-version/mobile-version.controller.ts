import { Controller, Get } from '@nestjs/common';

function versionCode(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

@Controller('mobile-version')
export class MobileVersionController {
  @Get('android')
  android() {
    const latestVersionCode = versionCode(process.env.ANDROID_LATEST_VERSION_CODE, 2);
    return {
      latestVersionCode,
      updateUrl: process.env.ANDROID_UPDATE_URL || null,
    };
  }
}
