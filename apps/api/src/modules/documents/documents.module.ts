import { Module } from '@nestjs/common';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { MeetingDocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

/** KI-18 schlank (K3-d.1, E-K3-23): Unterlagen zu Terminen mit Text und Fundstellen */
@Module({
  imports: [MeetingsModule],
  controllers: [MeetingDocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
