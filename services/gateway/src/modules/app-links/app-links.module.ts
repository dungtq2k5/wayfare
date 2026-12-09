import { Module } from '@nestjs/common';
import { AppLinksController } from './app-links.controller';

/** The Digital Asset Links file, so Android opens the sticker host's links in the app. */
@Module({ controllers: [AppLinksController] })
export class AppLinksModule {}
