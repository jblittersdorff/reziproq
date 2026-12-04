import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { sql, type TenantTransaction } from '@reziproq/db';
import {
  type ColleagueInvitations,
  colleagueInvitationsSchema,
  type InviteColleague,
  type UserLocale,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CustomersService } from '../customers/customers.service.js';
import { InvitationsService } from '../invitations/invitations.service.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

/**
 * LP-01 (K5-b.5, T5-03): Person einladen in die Akte beim Lieferanten. Einladen darf ein Admin oder,
 * wer in dieser Akte Sponsor oder Key Account ist (E-K5-3: Rollen Sponsor, Key Account, Mitglied).
 * Angelegt wird die Einladung wie beim Käufer (Mail mit Link, Verlauf), hier in der Sitzung des
 * Lieferanten mit dem Kunden im Kontext; angenommen über /einladung/<token> (app_einladung_annehmen).
 */
@Injectable()
export class SupplierInvitationsService {
  constructor(
    @Inject(CustomersService) private readonly customers: CustomersService,
    @Inject(InvitationsService) private readonly invitations: InvitationsService,
  ) {}

  private async canInvite(tx: TenantTransaction, auth: AuthContext, relationshipId: string) {
    if (auth.orgRole === 'admin') return true;
    const [row] = (
      await tx.execute<{ team_role: string }>(sql`
        select team_role from relationship_member
        where relationship_id = ${relationshipId} and user_id = ${auth.userId}`)
    ).rows;
    return row?.team_role === 'sro' || row?.team_role === 'sponsor';
  }

  private async read(
    tx: TenantTransaction,
    auth: AuthContext,
    relationshipId: string,
  ): Promise<ColleagueInvitations> {
    const rows = (
      await tx.execute<{
        id: string;
        email: string;
        team_role: 'sro' | 'sponsor' | 'member' | null;
        expires_at: Date | string;
        accepted_at: Date | string | null;
        expired: boolean;
      }>(sql`
        select id, email, team_role_suggested as team_role, expires_at, accepted_at,
          expires_at <= app_now() as expired
        from invitation
        where relationship_id = ${relationshipId} and org_id = ${auth.organization?.id ?? null}
          and revoked_at is null
        order by created_at desc, id desc`)
    ).rows;
    return colleagueInvitationsSchema.parse({
      invitations: rows.map((row) => ({
        id: row.id,
        email: row.email,
        teamRole: row.team_role,
        status: row.accepted_at ? 'accepted' : row.expired ? 'expired' : 'open',
        expiresAt: new Date(row.expires_at).toISOString(),
        acceptedAt: row.accepted_at ? new Date(row.accepted_at).toISOString() : null,
      })),
      canInvite: await this.canInvite(tx, auth, relationshipId),
    });
  }

  list(auth: AuthContext, relationshipId: string) {
    return this.customers.inCustomer(auth, relationshipId, (tx) =>
      this.read(tx, auth, relationshipId),
    );
  }

  invite(auth: AuthContext, relationshipId: string, input: InviteColleague, locale: UserLocale) {
    return this.customers.inCustomer(auth, relationshipId, async (tx) => {
      const organization = auth.organization;
      if (!organization || !(await this.canInvite(tx, auth, relationshipId))) throw forbidden();
      await this.invitations.createInvitation(
        tx,
        auth,
        organization,
        relationshipId,
        { sroName: null },
        locale,
        {
          email: input.email,
          message: null,
          teamRole: input.teamRole,
          firstName: input.firstName,
        },
      );
      return this.read(tx, auth, relationshipId);
    });
  }
}
