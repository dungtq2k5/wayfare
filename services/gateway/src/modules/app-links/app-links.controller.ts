import { Controller, Get, Res, VERSION_NEUTRAL } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { ANDROID_APP_PACKAGE, assetLinks } from '@wayfare/contracts';
import { Auth, RateLimit, SkipClientHeader, SkipEnvelope } from '@wayfare/nest-common';
import type { Response } from 'express';
import type { Env } from '../../config/env.schema';

/**
 * `GET /.well-known/assetlinks.json` on the sticker host: Android reads it before it lets the app
 * open `/q/` links (`autoVerify`). Unprefixed, public, no client header (Android sends none), and
 * not in the OpenAPI document. With no fingerprint configured it is a 404, never an empty list.
 */
@ApiExcludeController()
@Auth('PUBLIC')
@RateLimit('PUBLIC_READ')
@SkipClientHeader()
@SkipEnvelope()
@Controller({ path: '.well-known', version: VERSION_NEUTRAL })
export class AppLinksController {
  private readonly body: string | null;

  constructor(config: ConfigService<Env, true>) {
    const prints = config.get('ANDROID_APP_CERT_SHA256', { infer: true });
    this.body =
      prints.length === 0 ? null : JSON.stringify(assetLinks(ANDROID_APP_PACKAGE, prints));
  }

  @Get('assetlinks.json')
  serve(@Res() res: Response): void {
    if (this.body === null) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/json').send(this.body);
  }
}
