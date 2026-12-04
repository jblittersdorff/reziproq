import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  type CreateSupplierNote,
  type CustomerRatingResponse,
  createSupplierNoteSchema,
  type SaveCustomerRating,
  type SupplierFrictionResponse,
  type SupplierNotes,
  saveCustomerRatingSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { CustomerPrivateService } from './customer-private.service.js';
import { SupplierFrictionService } from './supplier-friction.service.js';

/** LP-01 (K5-b.1): Nur für dich in der Akte des Lieferanten; der Käufer erreicht sie nie. */
@Controller('kunden/:id')
export class CustomerPrivateController {
  constructor(
    @Inject(CustomerPrivateService) private readonly privates: CustomerPrivateService,
    @Inject(SupplierFrictionService) private readonly friction: SupplierFrictionService,
  ) {}

  /** K5-e.2 (LA-01 KN-48): Reibung dieses Kunden aus den eigenen Daten, nur für den Lieferanten */
  @Get('reibung')
  @Requires('kunden.sehen')
  supplierFriction(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SupplierFrictionResponse> {
    return this.friction.get(auth, id);
  }

  @Get('kundenwert')
  @Requires('kunden.sehen')
  rating(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomerRatingResponse> {
    return this.privates.rating(auth, id);
  }

  @Put('kundenwert')
  @Requires('eigene_sicht.bearbeiten')
  saveRating(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(saveCustomerRatingSchema)) body: SaveCustomerRating,
  ): Promise<CustomerRatingResponse> {
    return this.privates.saveRating(auth, id, body);
  }

  @Get('notizen')
  @Requires('kunden.sehen')
  notes(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SupplierNotes> {
    return this.privates.notes(auth, id);
  }

  @Post('notizen')
  @Requires('eigene_sicht.bearbeiten')
  createNote(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createSupplierNoteSchema)) body: CreateSupplierNote,
  ): Promise<SupplierNotes> {
    return this.privates.createNote(auth, id, body);
  }

  @Delete('notizen/:noteId')
  @Requires('eigene_sicht.bearbeiten')
  deleteNote(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
  ): Promise<SupplierNotes> {
    return this.privates.deleteNote(auth, id, noteId);
  }
}
