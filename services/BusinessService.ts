import type { PlatformClient } from '~/infrastructure/http/PlatformClient';
import {
  BusinessRepository, DirectoryRepository, InvitationRepository,
} from '~/infrastructure/repositories/PlatformRepository';
import type { DirectoryBusiness, DirectoryPage, Invitation, Link, MyBusiness } from '~/types/platform';

const listOf = <T>(answer: T[] | { data: T[] } | null | undefined): T[] =>
  Array.isArray(answer) ? answer : Array.isArray(answer?.data) ? answer!.data : [];

const linkOf = (answer: { link: Link } | Link): Link =>
  'link' in answer && answer.link ? answer.link : answer as Link;

/**
 * Businesses as the platform knows them (root docs/29 §4.2): the public
 * directory, the person's links to businesses, and invitations.
 */
export class BusinessService {
  private readonly directory: DirectoryRepository;
  private readonly businesses: BusinessRepository;
  private readonly invitations: InvitationRepository;

  constructor(platform: PlatformClient) {
    this.directory = new DirectoryRepository(platform);
    this.businesses = new BusinessRepository(platform);
    this.invitations = new InvitationRepository(platform);
  }

  async search(params: { q?: string; kind?: string; page?: number }): Promise<DirectoryPage> {
    const answer = await this.directory.list(params);
    return {
      data: listOf(answer),
      meta: {
        page: Number(answer?.meta?.page ?? params.page ?? 1),
        per_page: Number(answer?.meta?.per_page ?? 20),
        total: Number(answer?.meta?.total ?? listOf(answer).length),
      },
    };
  }

  async listed(tenant: string): Promise<DirectoryBusiness> {
    const answer = await this.directory.get(tenant);
    return 'data' in answer && answer.data ? answer.data : answer as DirectoryBusiness;
  }

  /** Sends a message to a business. The key makes a retried send count once. */
  async inquire(tenant: string, message: string, phone: string | null, idempotencyKey: string): Promise<Link> {
    const body: { message: string; phone?: string } = { message: message.trim() };
    if (phone && phone.trim()) body.phone = phone.trim();
    return linkOf(await this.directory.inquire(tenant, body, idempotencyKey));
  }

  async mine(): Promise<MyBusiness[]> {
    return listOf(await this.businesses.list());
  }

  invitation(token: string): Promise<Invitation> {
    return this.invitations.get(token);
  }

  async accept(token: string): Promise<Link> {
    return linkOf(await this.invitations.accept(token));
  }
}
