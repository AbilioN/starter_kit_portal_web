import { CRM_URL, OWNER, withTenant } from './env';

type Json = Record<string, any>;

/**
 * The CRM's admin API, as the tenant owner: how a test prepares what the
 * business does in its panel (list itself in the directory, move a deal to a
 * stage that grants the portal, book a space, sell a seat). Adapted from
 * starter_kit_nuxt_admin/tests/e2e/support/api.ts.
 */
export class Crm {
  private constructor(private readonly token: string) {}

  static async owner(): Promise<Crm> {
    const response = await fetch(`${CRM_URL}${withTenant('/api/admin/login')}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(OWNER),
    });
    if (!response.ok) throw new Error(`CRM login -> ${response.status}: ${await response.text()}`);
    return new Crm((await response.json()).token);
  }

  async call(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, data?: Json): Promise<any> {
    const response = await fetch(`${CRM_URL}/api/admin${withTenant(path)}`, {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.token}`,
        ...(data ? { 'Content-Type': 'application/json' } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`CRM ${method} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) : null;
  }

  /** A multipart upload (a menu or dish photo, root docs/31 §3). */
  async upload(path: string, field: string, file: { name: string; type: string; bytes: Buffer }): Promise<any> {
    const form = new FormData();
    form.append(field, new Blob([new Uint8Array(file.bytes)], { type: file.type }), file.name);
    const response = await fetch(`${CRM_URL}/api/admin${withTenant(path)}`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${this.token}` },
      body: form,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`CRM upload ${path} -> ${response.status}: ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) : null;
  }

  /** The business in the platform's directory (root docs/29 §5.6). */
  publish(profile: { name: string; kind?: string; description?: string; city?: string }): Promise<Json> {
    return this.call('PUT', '/public-profile', { listed: true, ...profile });
  }

  async contactByEmail(email: string): Promise<Json | undefined> {
    const { data } = await this.call('GET', `/contacts?q=${encodeURIComponent(email)}`);
    return (data as Json[]).find(contact => contact.email === email);
  }

  async dealsOf(contactId: string): Promise<Json[]> {
    return (await this.call('GET', `/deals?contact_id=${encodeURIComponent(contactId)}`)).data;
  }

  /** A stage of the default pipeline that grants the portal: where the match happens. */
  async grantingStage(): Promise<Json> {
    const { data } = await this.call('GET', '/pipelines');
    const pipeline = (data.pipelines as Json[]).find(p => p.is_default) ?? data.pipelines[0];
    const existing = (pipeline.stages as Json[]).find(stage => stage.grants_portal && stage.is_active);
    if (existing) return existing;
    return (await this.call('POST', `/pipelines/${pipeline.id}/stages`, { name: 'Client', grants_portal: true })).data;
  }

  async moveDeal(dealId: string, stageId: string): Promise<void> {
    await this.call('PATCH', `/deals/${dealId}/stage`, { stage_id: stageId });
  }

  async spaceWithLayout(name: string, document: Json, adaptable = false): Promise<{ space: Json; layout: Json }> {
    const space = (await this.call('POST', '/resources', { name, customer_can_rearrange: adaptable })).data;
    const layout = (await this.call('POST', `/resources/${space.id}/layouts`, { name: 'Banquet' })).data;
    await this.call('PUT', `/space-layouts/${layout.id}/document`, { base_version: 0, document });
    return { space, layout };
  }
}
