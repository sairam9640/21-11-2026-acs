const rawConfiguredApiUrl =
  (import.meta as any).env?.VITE_API_BASE_URL ||
  (import.meta as any).env?.VITE_API_URL ||
  '';
const API_BASE = rawConfiguredApiUrl
  ? `${rawConfiguredApiUrl.replace(/\/$/, '').replace(/\/api\/v1$/, '')}/api/v1`
  : '/api/v1';

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  correlationId?: string;
  [key: string]: any;
}

/** Requests never throw. Wrap one in this where a refusal has to reach the catch block. */
export const must = <T,>(res: ApiResponse<T>): ApiResponse<T> => {
  if (!res || res.success === false) throw new Error(res?.error || 'The server did not accept it.');
  return res;
};

class ApiService {
  private token: string | null = null;
  private tenantSlug: string | null = null;
  private isImpersonating: boolean = false;

  constructor() {
    this.token = localStorage.getItem('ai_isp_os_token');
    this.tenantSlug = localStorage.getItem('ai_isp_os_tenant_slug');
    this.isImpersonating = localStorage.getItem('ai_isp_os_is_impersonating') === 'true';
  }

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('ai_isp_os_token', token);
    } else {
      localStorage.removeItem('ai_isp_os_token');
    }
  }

  getToken(): string | null {
    return this.token || localStorage.getItem('ai_isp_os_token');
  }

  setTenantSlug(slug: string | null) {
    this.tenantSlug = slug;
    if (slug) {
      localStorage.setItem('ai_isp_os_tenant_slug', slug);
    } else {
      localStorage.removeItem('ai_isp_os_tenant_slug');
    }
  }

  setImpersonation(active: boolean, slug?: string | null) {
    this.isImpersonating = active;
    if (active) {
      localStorage.setItem('ai_isp_os_is_impersonating', 'true');
      if (slug) this.setTenantSlug(slug);
    } else {
      localStorage.removeItem('ai_isp_os_is_impersonating');
    }
  }

  getTenantSlug(): string | null {
    return this.tenantSlug;
  }

  getIsImpersonating(): boolean {
    return this.isImpersonating;
  }

  private isTenantEndpoint(endpoint: string): boolean {
    return (
      endpoint.startsWith('/operator') ||
      endpoint.startsWith('/noc') ||
      endpoint.startsWith('/customer') ||
      endpoint.startsWith('/technician') ||
      endpoint.startsWith('/auth/operator') ||
      endpoint.startsWith('/auth/technician') ||
      endpoint.startsWith('/auth/customer')
    );
  }

  private async request<T = any>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-correlation-id': correlationId,
      ...(options.headers as Record<string, string>),
    };

    // Attach x-tenant-slug when present
    if (this.tenantSlug && !endpoint.startsWith('/auth/operator/login')) {
      headers['x-tenant-slug'] = this.tenantSlug;
    }

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      let data: any;
      const text = await response.text();
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        return {
          success: false,
          error: response.ok
            ? 'Server returned non-JSON response'
            : `Server Error (${response.status}): Service temporarily unavailable`,
          status: response.status,
          correlationId: response.headers.get('x-correlation-id') || correlationId,
        };
      }

      if (!response.ok) {
        if (response.status === 401 && this.token && !endpoint.startsWith('/auth/')) {
          window.dispatchEvent(new Event('auth:expired'));
        }
        return {
          ...data,
          success: false,
          error: data.error || `HTTP error ${response.status}`,
          status: response.status,
          correlationId: response.headers.get('x-correlation-id') || correlationId,
        };
      }
      return data;
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network communication error',
        correlationId,
      };
    }
  }

  // Auth Endpoints
  async checkSuperAdminSetup() {
    return this.request<{ success: boolean; setupRequired: boolean; hasSuperAdmin: boolean }>('/auth/superadmin/setup-status');
  }

  async superAdminInitialSetup(payload: { fullName: string; email: string; phone?: string; password: string; setupToken?: string }) {
    return this.request('/auth/superadmin/register-initial', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async superAdminRequestOtp(email: string) {
    return this.request('/auth/superadmin/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  /** Asks for the second code; set by the window that shows the question */
  askSecondCode: ((wrong: string | null) => Promise<string | null>) | null = null;

  /** Staff sign-in. When the account has a second step, the code is asked for and the same request is sent again. */
  private async signIn(endpoint: string, body: Record<string, unknown>) {
    let res: any = await this.request(endpoint, { method: 'POST', body: JSON.stringify(body) });
    while (!res.success && ['TWO_STEP_NEEDED', 'TWO_STEP_WRONG'].includes(res.code) && this.askSecondCode) {
      const twoStepCode = await this.askSecondCode(res.code === 'TWO_STEP_WRONG' ? res.error : null);
      if (!twoStepCode) return { ...res, error: 'Sign-in was stopped. The second code is needed.' };
      res = await this.request(endpoint, { method: 'POST', body: JSON.stringify({ ...body, twoStepCode }) });
    }
    return res;
  }

  async superAdminVerifyOtp(email: string, otp: string) {
    return this.signIn('/auth/superadmin/verify-otp', { email, otp });
  }

  async getOperatorAuthPolicy() {
    return this.request('/auth/operator/policy');
  }

  async operatorRequestOtp(phone: string, slug?: string) {
    return this.request('/auth/operator/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, slug: slug || undefined }),
    });
  }

  async operatorVerifyOtp(phone: string, otp: string, slug?: string) {
    return this.signIn('/auth/operator/verify-otp', { phone, otp, slug: slug || undefined });
  }

  async operatorLogin(email?: string, password?: string, slug?: string) {
    return this.signIn('/auth/operator/login', { email, password, slug: slug || undefined });
  }

  async operatorForgotPassword(phone: string, slug?: string) {
    return this.request('/auth/operator/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ phone, slug: slug || undefined }),
    });
  }

  async operatorResetPassword(phone: string, otp: string, newPassword: string, slug?: string) {
    return this.request('/auth/operator/reset-password', {
      method: 'POST',
      body: JSON.stringify({ phone, otp, newPassword, slug: slug || undefined }),
    });
  }

  async technicianRequestOtp(phone: string, slug?: string) {
    return this.request('/auth/technician/request-otp', {
      method: 'POST',
      body: JSON.stringify({
        phone,
        tenantSlug: slug || this.tenantSlug,
      }),
    });
  }

  async technicianLogin(phone?: string, password?: string, otp?: string, slug?: string) {
    return this.signIn('/auth/technician/login', {
        phone,
        password: password || undefined,
        otp: otp || undefined,
        tenantSlug: slug || this.tenantSlug,
      });
  }

  async requestCustomerOtp(customerNumberOrPhone: string, tenantSlug?: string) {
    const slug = tenantSlug || (this.tenantSlug && this.tenantSlug !== 'apex' ? this.tenantSlug : undefined);
    return this.request('/auth/customer/request-otp', {
      method: 'POST',
      body: JSON.stringify({
        customerNumber: customerNumberOrPhone,
        phone: customerNumberOrPhone,
        username: customerNumberOrPhone,
        ...(slug ? { tenantSlug: slug } : {}),
      }),
    });
  }

  async customerLogin(credentials: { customerNumber?: string; phone?: string; username?: string; password?: string; otp?: string; tenantSlug?: string } | string) {
    const fallbackSlug = this.tenantSlug && this.tenantSlug !== 'apex' ? this.tenantSlug : undefined;
    const payload = typeof credentials === 'string'
      ? { customerNumber: credentials, phone: credentials, ...(fallbackSlug ? { tenantSlug: fallbackSlug } : {}) }
      : {
          customerNumber: credentials.customerNumber || credentials.username || credentials.phone,
          phone: credentials.phone,
          password: credentials.password,
          otp: credentials.otp,
          ...(credentials.tenantSlug || fallbackSlug ? { tenantSlug: credentials.tenantSlug || fallbackSlug } : {}),
        };

    return this.request('/auth/customer/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async customerSetPasswordWithOtp(payload: { customerNumber: string; otp: string; newPassword: string; tenantSlug?: string }) {
    return this.request('/auth/customer/set-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getMe() {
    return this.request('/auth/me');
  }

  /** Generic GET — for calling arbitrary authenticated endpoints */
  async get(endpoint: string) {
    return this.request(endpoint);
  }

  /** Generic POST — for calling arbitrary authenticated endpoints */
  async post(endpoint: string, body?: any) {
    return this.request(endpoint, {
      method: 'POST',
      body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
  }

  /** Generic PUT — for calling arbitrary authenticated endpoints */
  async patch(endpoint: string, body?: any) {
    return this.request(endpoint, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined });
  }

  async put(endpoint: string, body?: any) {
    return this.request(endpoint, {
      method: 'PUT',
      body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
  }

  /** Generic DELETE — for calling arbitrary authenticated endpoints */
  async delete(endpoint: string) {
    return this.request(endpoint, {
      method: 'DELETE',
    });
  }

  // Super Admin Endpoints
  async getSuperAdminDashboard(params?: { tenantId?: string; slug?: string }) {
    const query = params ? `?${new URLSearchParams(params as any).toString()}` : '';
    return this.request(`/superadmin/dashboard${query}`);
  }

  async getGlobalAuditLogs(params?: { action?: string; targetResource?: string; limit?: number }) {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/superadmin/audit?${query}`);
  }

  // Super Admin Settings (SMTP & WhatsApp Web)
  async getSuperAdminSettings() {
    return this.request('/superadmin/settings');
  }

  async saveSmtpSettings(payload: { user: string; pass?: string; fromName?: string; host?: string; port?: number; secure?: boolean }) {
    return this.request('/superadmin/settings/smtp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async testSmtpConnection(payload: { user?: string; pass?: string; fromName?: string; host?: string; port?: number; secure?: boolean; targetEmail?: string }) {
    return this.request('/superadmin/settings/smtp/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async saveOperatorAuthPolicy(payload: { allowOtp: boolean; allowPassword: boolean; primaryMethod?: 'OTP' | 'PASSWORD' }) {
    return this.request('/superadmin/settings/operator-auth', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getWhatsAppStatus() {
    return this.request('/superadmin/settings/whatsapp/status');
  }

  async generateWhatsAppQr(forceFresh = false) {
    return this.request('/superadmin/settings/whatsapp/generate-qr', {
      method: 'POST',
      body: JSON.stringify({ forceFresh }),
    });
  }

  async requestWhatsAppPairingCode(phone: string) {
    return this.request('/superadmin/settings/whatsapp/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async disconnectWhatsApp() {
    return this.request('/superadmin/settings/whatsapp/disconnect', {
      method: 'POST',
    });
  }

    async sendTestWhatsAppMessage(phone: string, message?: string) {
    return this.request('/superadmin/settings/whatsapp/test', {
      method: 'POST',
      body: JSON.stringify({ phone, message }),
    });
  }

  buildQueryString(params?: Record<string, any>): string {
    if (!params) return '';
    const cleanParams: Record<string, string> = {};
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined && val !== null && val !== '' && val !== 'undefined' && val !== 'null') {
        cleanParams[key] = String(val);
      }
    }
    const qs = new URLSearchParams(cleanParams).toString();
    return qs ? `?${qs}` : '';
  }

  // Pending Operator Mappings & WhatsApp Alerts (Strict Multi-Tenant TR-069)
  async getPendingMappings(params?: { status?: string; search?: string; page?: number; limit?: number }) {
    const qs = this.buildQueryString(params);
    return this.request(`/superadmin/pending-mappings${qs}`);
  }

  async getOperatorPendingMappings(params?: { status?: string; search?: string; page?: number; limit?: number }) {
    const qs = this.buildQueryString(params);
    return this.request(`/operator/pending-mappings${qs}`);
  }

  async claimPendingMapping(id: string) {
    return this.request(`/operator/pending-mappings/${id}/claim`, {
      method: 'POST',
    });
  }

  async claimAllPendingMappings() {
    return this.request('/operator/pending-mappings/claim-all', {
      method: 'POST',
    });
  }

  async syncFleetDiscovery() {
    return this.request('/operator/devices/sync-fleet', {
      method: 'POST',
    });
  }

  async getPendingMappingsCount() {
    return this.request('/superadmin/pending-mappings/count');
  }

  async assignPendingMapping(id: string, tenantId: string) {
    return this.request(`/superadmin/pending-mappings/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ tenantId }),
    });
  }

  async bulkAssignPendingMappings(payload: { ids?: string[]; tenantId: string; assignAllPending?: boolean }) {
    return this.request('/superadmin/pending-mappings/bulk-assign', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async bulkClaimPendingMappings(payload: { ids?: string[]; claimAll?: boolean }) {
    return this.request('/operator/pending-mappings/bulk-claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async ignorePendingMapping(id: string) {
    return this.request(`/superadmin/pending-mappings/${id}/ignore`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async deletePendingMapping(id: string) {
    return this.request(`/superadmin/pending-mappings/${id}`, {
      method: 'DELETE',
    });
  }

  async getSuperAdminAlertSettings() {
    return this.request('/superadmin/settings/alerts');
  }

  async saveSuperAdminAlertSettings(payload: {
    whatsappEnabled: boolean;
    recipientPhone: string;
    alertOnPendingDevice: boolean;
    cooldownMinutes?: number;
  }) {
    return this.request('/superadmin/settings/alerts', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async testSuperAdminWhatsAppAlert(phone?: string) {
    return this.request('/superadmin/settings/alerts/test-whatsapp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async getTenants(params?: { search?: string; status?: string }) {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/superadmin/tenants?${query}`);
  }

  async createTenant(payload: any) {
    return this.request('/superadmin/tenants', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getTenantDetail(id: string) {
    return this.request(`/superadmin/tenants/${id}`);
  }

  async updateTenant(id: string, payload: any) {
    return this.request(`/superadmin/tenants/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async changeAcsPassword(id: string, step: 'change' | 'send' | 'retire') {
    return this.request(`/superadmin/tenants/${id}/acs-password`, { method: 'POST', body: JSON.stringify({ step }) });
  }

  async deleteTenant(id: string, confirm: string) {
    return this.request(`/superadmin/tenants/${id}?confirm=${encodeURIComponent(confirm)}`, {
      method: 'DELETE',
    });
  }

  async updateTenantStatus(id: string, status: string) {
    return this.request(`/superadmin/tenants/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async updateTenantPlan(id: string, payload: any) {
    return this.request(`/superadmin/tenants/${id}/plan`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  async getCwmpStatus() {
    return this.request('/operator/cwmp/status');
  }

  async getSuperAdminUsers(params?: { search?: string; role?: string; status?: string }) {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/superadmin/users?${query}`);
  }

  async createSuperAdminUser(payload: any) {
    return this.request('/superadmin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateSuperAdminUser(id: string, payload: any) {
    return this.request(`/superadmin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteSuperAdminUser(id: string) {
    return this.request(`/superadmin/users/${id}`, {
      method: 'DELETE',
    });
  }

  async superAdminSendUserResetOtp(id: string) {
    return this.request(`/superadmin/users/${id}/send-reset-otp`, {
      method: 'POST',
    });
  }

  async superAdminResetUserPassword(id: string, newPassword: string, otp?: string) {
    return this.request(`/superadmin/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword, ...(otp ? { otp } : {}) }),
    });
  }

  async getSuperAdminPlans() {
    return this.request('/superadmin/plans');
  }

  async getAuditLogs(params?: any) {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/superadmin/audit?${query}`);
  }

  // Operator Endpoints
  async getOperatorDashboard() {
    return this.request('/operator/dashboard/summary');
  }

  async getCustomers(params?: { search?: string; status?: string; area?: string }) {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/operator/customers?${query}`);
  }

  async createCustomer(payload: any) {
    return this.request('/operator/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateCustomer(customerId: string, payload: any) {
    return this.request(`/operator/customers/${customerId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteCustomer(customerId: string) {
    return this.request(`/operator/customers/${customerId}`, {
      method: 'DELETE',
    });
  }

  async getCustomer360(customerId: string) {
    return this.request(`/operator/customers/${customerId}/360`);
  }

  async uploadCustomerDocument(customerId: string, payload: any) {
    return this.request(`/operator/customers/${customerId}/documents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async deleteCustomerDocument(customerId: string, docId: string) {
    return this.request(`/operator/customers/${customerId}/documents/${docId}`, {
      method: 'DELETE',
    });
  }

  async assignCustomerAsset(customerId: string, payload: any) {
    return this.request(`/operator/customers/${customerId}/assets/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async logCustomerUnmaskAudit(customerId: string, fieldName: string) {
    return this.request(`/operator/customers/${customerId}/unmask-audit`, {
      method: 'POST',
      body: JSON.stringify({ fieldName }),
    });
  }

  async createOperatorCustomerTicket(customerId: string, payload: any) {
    return this.request(`/operator/customers/${customerId}/tickets`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getDevices(params?: any) {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/operator/devices?${query}`);
  }

  async getDeviceDetail(id: string) {
    return this.request(`/operator/devices/${id}`);
  }

  async assignDeviceToSubscriber(deviceId: string, payload: any) {
    return this.request(`/operator/devices/${deviceId}/assign-subscriber`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async bindCustomerDevice(customerId: string, payload: { deviceId?: string; macAddress?: string; serialNumber?: string }) {
    return this.request(`/operator/customers/${customerId}/bind-device`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async unbindCustomerDevice(customerId: string) {
    return this.request(`/operator/customers/${customerId}/unbind-device`, {
      method: 'POST',
    });
  }

  async updateDeviceWifi(deviceId: string, payload: any) {
    return this.request(`/operator/devices/${deviceId}/wifi`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateDeviceWan(deviceId: string, payload: any) {
    return this.request(`/operator/devices/${deviceId}/wan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async blockDeviceClient(deviceId: string, mac: string, block: boolean) {
    return this.request(`/operator/devices/${deviceId}/block-client`, {
      method: 'POST',
      body: JSON.stringify({ mac, block }),
    });
  }

  async deleteDevice(id: string) {
    return this.request(`/operator/devices/${id}`, {
      method: 'DELETE',
    });
  }

  async summonDevice(id: string) {
    return this.request(`/operator/devices/${id}/summon`, {
      method: 'POST',
    });
  }

  async setPeriodicInformInterval(id: string, intervalSeconds: number, enabled = true) {
    return this.request(`/operator/devices/${id}/periodic-inform`, {
      method: 'POST',
      body: JSON.stringify({ intervalSeconds, enabled }),
    });
  }

  async summonAllDevices() {
    return this.request('/operator/devices/summon-all', {
      method: 'POST',
    });
  }

  // WAN Profile Management Endpoints
  async getWanProfiles(deviceId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles`);
  }

  async syncLiveWanProfiles(deviceId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/sync-live`, {
      method: 'POST',
    });
  }

  async getWanProfile(deviceId: string, profileId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${profileId}`);
  }

  async createWanProfile(deviceId: string, payload: any) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateWanProfile(deviceId: string, profileId: string, payload: any) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${profileId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async duplicateWanProfile(deviceId: string, profileId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${profileId}/duplicate`, {
      method: 'POST',
    });
  }

  async deleteWanProfile(deviceId: string, profileId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${encodeURIComponent(profileId)}`, {
      method: 'DELETE',
    });
  }

  async commitWanProfile(deviceId: string, profileId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${profileId}/commit`, {
      method: 'POST',
    });
  }

  async backupWanProfile(deviceId: string, profileId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${profileId}/backup`, {
      method: 'POST',
    });
  }

  async rollbackWanProfile(deviceId: string, profileId: string) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/${profileId}/rollback`, {
      method: 'POST',
    });
  }

  async diffWanProfile(deviceId: string, payload: { profileId?: string; proposedProfile: any }) {
    return this.request(`/operator/devices/${deviceId}/wan/profiles/diff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Operator WhatsApp Settings
  async getOperatorWhatsAppStatus() {
    return this.request('/operator/settings/whatsapp/status');
  }

  async generateOperatorWhatsAppQR() {
    return this.request('/operator/settings/whatsapp/generate-qr', {
      method: 'POST',
    });
  }

  async requestOperatorWhatsAppPairingCode(phone: string) {
    return this.request('/operator/settings/whatsapp/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async disconnectOperatorWhatsApp() {
    return this.request('/operator/settings/whatsapp/disconnect', {
      method: 'POST',
    });
  }

  async rebootDevice(deviceId: string) {
    return this.request(`/operator/devices/${deviceId}/reboot`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async getOlts() {
    return this.request('/operator/network/olts');
  }

  async createOlt(payload: any) {
    return this.request('/operator/network/olts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateOlt(id: string, payload: any) {
    return this.request(`/operator/network/olts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteOlt(id: string) {
    return this.request(`/operator/network/olts/${id}`, {
      method: 'DELETE',
    });
  }

  async getPons(oltId?: string) {
    const q = oltId ? `?oltId=${encodeURIComponent(oltId)}` : '';
    return this.request(`/operator/network/pons${q}`);
  }

  async createPon(payload: any) {
    return this.request('/operator/network/pons', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async createPonPort(payload: any) {
    return this.createPon(payload);
  }

  async deletePon(id: string) {
    return this.request(`/operator/network/pons/${id}`, {
      method: 'DELETE',
    });
  }

  async deletePonPort(id: string) {
    return this.deletePon(id);
  }

  async getFiberNodes(type?: string, search?: string) {
    const params = new URLSearchParams();
    if (type && type !== 'all') params.append('type', type);
    if (search) params.append('search', search);
    const q = params.toString() ? `?${params.toString()}` : '';
    return this.request(`/operator/network/nodes${q}`);
  }

  async createFiberNode(payload: any) {
    return this.request('/operator/network/nodes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateFiberNode(id: string, payload: any) {
    return this.request(`/operator/network/nodes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteFiberNode(id: string) {
    return this.request(`/operator/network/nodes/${id}`, {
      method: 'DELETE',
    });
  }

  async getFiberNodeDetails(id: string) {
    return this.request(`/operator/network/nodes/${id}/details`);
  }

  async localizeFiberCut(payload: { startNodeId: string; endNodeId?: string; measuredDistanceMeters: number }) {
    return this.request('/operator/fiber/otdr/localize', { method: 'POST', body: JSON.stringify(payload) });
  }

  async getFiberMapQuality() {
    return this.request('/operator/fiber/validation/quality-score');
  }

  async getSignalDays(deviceId: string, days = 90) {
    return this.request(`/operator/devices/${deviceId}/signal-days?days=${days}`);
  }

  async getFallingSignal() {
    return this.request('/operator/gis/falling-signal');
  }

  async getCustomerFiberBudget(customerId: string) {
    return this.request(`/operator/fiber/budget/customer/${customerId}`);
  }

  async getFiberSegments(category?: string, search?: string) {
    const params = new URLSearchParams();
    if (category && category !== 'all') params.append('category', category);
    if (search) params.append('search', search);
    const q = params.toString() ? `?${params.toString()}` : '';
    return this.request(`/operator/network/segments${q}`);
  }

  async createFiberSegment(payload: any) {
    return this.request('/operator/network/segments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateFiberSegment(id: string, payload: any) {
    return this.request(`/operator/network/segments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteFiberSegment(id: string) {
    return this.request(`/operator/network/segments/${id}`, {
      method: 'DELETE',
    });
  }

  async linkCustomerFiber(payload: {
    customerId: string;
    fatBoxId?: string;
    fatPortNumber?: number;
    splitterId?: string;
    ponPortId?: string;
    oltId?: string;
    dropCableLengthMeters?: number;
  }) {
    return this.request('/operator/network/link-customer', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getGisLayers() {
    return this.request('/operator/gis/layers');
  }

  async getGisAutoTopology(sync = true) {
    return this.request(`/operator/gis/auto-topology?sync=${sync ? 'true' : 'false'}`);
  }

  async syncGisDiscovery() {
    return this.request('/operator/gis/sync-discovery', { method: 'POST' });
  }

  async updateGisOntLocation(deviceId: string, lat: number, lng: number) {
    return this.request(`/operator/gis/onts/${deviceId}/location`, {
      method: 'PUT',
      body: JSON.stringify({ lat, lng }),
    });
  }

  async clearGisOntLocation(deviceId: string) {
    return this.request(`/operator/gis/onts/${deviceId}/location`, {
      method: 'DELETE',
    });
  }

  async universalTrace(query: string, type = 'auto') {
    return this.request(`/operator/gis/trace?q=${encodeURIComponent(query)}&type=${encodeURIComponent(type)}`);
  }

  async traceCustomerRoute(customerId: string) {
    return this.request(`/operator/gis/trace/customer/${customerId}`);
  }

  async calculateFaultImpact(componentType: string, componentId: string) {
    return this.request('/operator/gis/fault-impact', {
      method: 'POST',
      body: JSON.stringify({ componentType, componentId }),
    });
  }

  // Deterministic Billing & Invoices
  async generateInvoice(payload: { customerId: string; discountAmount?: number; taxRatePercent?: number; description?: string; amount?: number }) {
    return this.request('/operator/billing/invoices/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async settleInvoice(id: string, payload?: { paymentMethod?: string; transactionReference?: string; amountPaid?: number }) {
    return this.request(`/operator/billing/invoices/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  }

  async radius(path = '', body?: unknown, method = 'POST') {
    return this.request(`/operator/radius${path}`, body || method === 'DELETE' ? { method, ...(body ? { body: JSON.stringify(body) } : {}) } : {});
  }

  /** Company admin: only this company's own operators */
  async company(path: string, body?: unknown, method = 'POST') {
    return this.request(`/company/${path}`, body ? { method, body: JSON.stringify(body) } : {});
  }

  /** Platform owner: all companies */
  async companies(path = '', body?: unknown, method = 'POST') {
    return this.request(`/superadmin/companies${path}`, body || method === 'DELETE' ? { method, ...(body ? { body: JSON.stringify(body) } : {}) } : {});
  }

  async moveOperatorToCompany(tenantId: string, companyId: string | null) {
    return this.request(`/superadmin/tenants/${tenantId}/company`, { method: 'PUT', body: JSON.stringify({ companyId }) });
  }

  async getInvoices(params: { status?: string; search?: string; page?: number }) {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
    return this.request(`/operator/billing/invoices?${query}`);
  }

  async sendInvoice(id: string) {
    return this.request(`/operator/billing/invoices/${encodeURIComponent(id)}/send`, { method: 'POST' });
  }

  async cancelInvoice(id: string, reason: string) {
    return this.request(`/operator/billing/invoices/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
  }

  async getPayLink(customerId: string) {
    return this.request(`/operator/billing/customers/${customerId}/pay-link`, { method: 'POST' });
  }

  async getOperationSettings() {
    return this.request('/operator/settings/operations');
  }

  async saveOperationSettings(changes: Record<string, unknown>) {
    return this.request('/operator/settings/operations', { method: 'PUT', body: JSON.stringify(changes) });
  }

  async getNetworkAlarms() {
    return this.request('/operator/network-alarms');
  }

  async testNetworkAlarm() {
    return this.request('/operator/network-alarms/test', { method: 'POST' });
  }

  async markNetworkAlarmSeen(id: string) {
    return this.request(`/operator/network-alarms/${id}/seen`, { method: 'POST' });
  }

  async getStaff() {
    return this.request('/operator/staff');
  }

  async saveStaff(id: string | undefined, person: Record<string, unknown>) {
    return this.request(id ? `/operator/staff/${id}` : '/operator/staff', { method: id ? 'PUT' : 'POST', body: JSON.stringify(person) });
  }

  /** The public payment page: no sign-in, only the private address */
  async payLink(token: string, action = '', body?: Record<string, unknown>) {
    return this.request(`/pay/${encodeURIComponent(token)}${action ? `/${action}` : ''}`, body ? { method: 'POST', body: JSON.stringify(body) } : {});
  }

  async checkCustomerPayment(transactionId: string) {
    return this.request('/customer/pay/check', { method: 'POST', body: JSON.stringify({ transactionId }) });
  }

  async getOperatorCustomerInvoices(customerId: string) {
    return this.request(`/operator/billing/invoices/customer/${customerId}`);
  }

  /**
   * Fetch and open/download an HTML tax invoice using Authorization header (never puts JWT in URL)
   */
  async openInvoiceReceipt(receiptPath: string, invoiceLabel?: string) {
    const token = this.getToken();
    if (!token) {
      throw new Error('Authentication token required. Please sign in.');
    }
    const cleanPath = receiptPath.startsWith('/api/v1')
      ? `${API_BASE}${receiptPath.slice('/api/v1'.length)}`
      : receiptPath.startsWith('/')
      ? `${API_BASE}${receiptPath}`
      : `${API_BASE}/${receiptPath}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    const slug = this.getTenantSlug();
    if (slug) headers['X-Tenant-Slug'] = slug;

    const res = await fetch(cleanPath, { method: 'GET', headers });
    if (!res.ok) {
      let errMsg = `Failed to download invoice (${res.status})`;
      try {
        const parsed = await res.json();
        if (parsed?.error) errMsg = parsed.error;
      } catch {
        const text = await res.text().catch(() => '');
        if (text) errMsg = text;
      }
      throw new Error(errMsg);
    }

    const pdf = (res.headers.get('content-type') || '').includes('pdf');
    const blob = new Blob([await res.arrayBuffer()], { type: pdf ? 'application/pdf' : 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const popup = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (!popup) {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${(invoiceLabel || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_')}.${pdf ? 'pdf' : 'html'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  /** Saves a file that needs the sign-in to be read. */
  async downloadFile(path: string, fileName: string) {
    const slug = this.getTenantSlug();
    const res = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${this.getToken()}`, ...(slug ? { 'x-tenant-slug': slug } : {}) } });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `The file could not be made (${res.status})`);
    this.saveFile(await res.blob(), fileName);
  }

  saveFile(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /** Copies in a cloud and how long old readings stay */
  async storage(action = '', body?: Record<string, unknown>) {
    return this.request(`/superadmin/storage${action}`, body ? { method: action ? 'POST' : 'PUT', body: JSON.stringify(body) } : {});
  }

  // Plan Management & Expiring Subscriptions
  async getPlanCatalog(params?: { sortBy?: string; status?: string; search?: string }) {
    const q = new URLSearchParams();
    if (params?.sortBy) q.append('sortBy', params.sortBy);
    if (params?.status) q.append('status', params.status);
    if (params?.search) q.append('search', params.search);
    const queryStr = q.toString() ? `?${q.toString()}` : '';
    return this.request(`/operator/plans/catalog${queryStr}`);
  }

  async createPlanCatalog(payload: any) {
    return this.request('/operator/plans/catalog', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updatePlanCatalog(id: string, payload: any) {
    return this.request(`/operator/plans/catalog/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async togglePlanStatus(id: string, isActive?: boolean) {
    return this.request(`/operator/plans/catalog/${id}/toggle-status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  }

  async deletePlanCatalog(id: string) {
    return this.request(`/operator/plans/catalog/${id}`, {
      method: 'DELETE',
    });
  }

  async getExpiringPlans(window = 'all', search?: string) {
    const params = new URLSearchParams();
    if (window) params.append('window', window);
    if (search) params.append('search', search);
    const q = params.toString() ? `?${params.toString()}` : '';
    return this.request(`/operator/plans/expiring${q}`);
  }

  async activateCustomerPlan(customerId: string, payload: any) {
    return this.request(`/operator/customers/${customerId}/plan/activate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async renewCustomerPlan(customerId: string, payload: any) {
    return this.request(`/operator/customers/${customerId}/plan/renew`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async retriggerPlanNotification(customerId: string, eventType: string) {
    return this.request(`/operator/customers/${customerId}/plan/retrigger-notification`, {
      method: 'POST',
      body: JSON.stringify({ eventType }),
    });
  }

  async getPlanNotificationTemplates() {
    return this.request('/operator/plans/templates');
  }

  async updatePlanNotificationTemplate(eventType: string, payload: any) {
    return this.request(`/operator/plans/templates/${eventType}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async triggerPlanExpiryCheck() {
    return this.request('/operator/plans/cron/check-expiries', {
      method: 'POST',
    });
  }

  async getIncidents() {
    return this.request('/operator/incidents');
  }

  async dispatchTechnician(incidentId: string, payload: any) {
    return this.request(`/operator/incidents/${incidentId}/dispatch-technician`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getTickets() {
    return this.request('/operator/tickets');
  }

  async getTechnicians() {
    return this.request('/operator/technicians');
  }

  async submitAiCommand(prompt: string) {
    return this.request('/operator/ai/command', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    });
  }

  async approveAiAction(interactionId: string) {
    return this.request(`/operator/ai/approve/${interactionId}`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async getOperatorReports() {
    return this.request('/operator/reports/summary');
  }

  // Technician Endpoints
  async getTechnicianJobs(status?: string) {
    return this.request(`/technician/jobs?status=${status || 'all'}`);
  }

  async getTechnicianJobDetail(id: string) {
    return this.request(`/technician/jobs/${id}`);
  }

  async updateChecklist(jobId: string, stepId: string, completed: boolean) {
    return this.request(`/technician/jobs/${jobId}/checklist`, {
      method: 'PATCH',
      body: JSON.stringify({ stepId, completed }),
    });
  }

  async measureOpticalPower(jobId: string, postRxPowerDbm: number) {
    return this.request(`/technician/jobs/${jobId}/measure-optical`, {
      method: 'POST',
      body: JSON.stringify({ postRxPowerDbm }),
    });
  }

  async completeTechnicianJob(jobId: string, payload: any) {
    return this.request(`/technician/jobs/${jobId}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Customer Endpoints
  async getCustomerHome() {
    return this.request('/customer/home');
  }

  async updateCustomerWifi(payload: any) {
    return this.request('/customer/wifi', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async forceCustomerWifiSync() {
    return this.request('/customer/wifi/force-sync', {
      method: 'POST',
    });
  }

  async getCustomerDevices() {
    return this.request('/customer/devices');
  }

  async blockCustomerClient(mac: string, block: boolean) {
    return this.request('/customer/devices/block', {
      method: 'POST',
      body: JSON.stringify({ mac, block }),
    });
  }

  async getCustomerTickets() {
    return this.request('/customer/tickets');
  }

  async createCustomerTicket(payload: any) {
    return this.request('/customer/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async customerAiChat(message: string) {
    return this.request('/customer/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  // Part 1.2: Approvals Workbench
  async getApprovals(status = 'pending') {
    return this.request(`/operator/approvals?status=${status}`);
  }

  async decideApproval(id: string, decision: 'approved' | 'rejected', notes?: string) {
    return this.request(`/operator/approvals/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    });
  }

  // Part 1.2: Optical Analytics
  async getOpticalAnalytics() {
    return this.request('/operator/optical/analytics');
  }

  // Part 1.2: Automation Rules Engine
  async getAutomationRules() {
    return this.request('/operator/automation-rules');
  }

  async saveAutomationRule(id: string | undefined, rule: Record<string, unknown>) {
    return this.request(`/operator/automation-rules${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(rule) });
  }

  async deleteAutomationRule(id: string) {
    return this.request(`/operator/automation-rules/${id}`, { method: 'DELETE' });
  }

  async getApprovalPolicy() {
    return this.request('/operator/approval-policy');
  }

  async saveApprovalPolicy(policy: Record<string, unknown>) {
    return this.request('/operator/approval-policy', { method: 'PUT', body: JSON.stringify(policy) });
  }

  async toggleAutomationRule(id: string) {
    return this.request(`/operator/automation-rules/${id}/toggle`, {
      method: 'PATCH',
    });
  }

  // Part 1.2: Hardware Asset Inventory
  async getInventory(filters: any = {}) {
    const params = new URLSearchParams(filters);
    return this.request(`/operator/inventory?${params.toString()}`);
  }

  async createInventoryItem(payload: any) {
    return this.request('/operator/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Part 1.2: Multi-Channel Messaging Broadcast
  async sendBroadcastMessage(payload: any) {
    return this.request('/operator/messaging/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // ==========================================
  // ENTERPRISE PAYMENT GATEWAYS & RECONCILIATION
  // ==========================================
  async getPaymentGateways() {
    return this.request('/operator/payments/gateways');
  }

  async updatePaymentGateway(payload: any) {
    return this.request('/operator/payments/gateways', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async getPaymentTransactions(params: any = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/operator/payments/transactions?${query}`);
  }

  async getDailyReconciliation(date?: string) {
    const query = date ? `?date=${date}` : '';
    return this.request(`/operator/payments/reconciliation/daily${query}`);
  }

  async getUpiId() {
    return this.request('/operator/payments/upi');
  }

  async updateUpiId(upiId: string) {
    return this.request('/operator/payments/gateways/upi', { method: 'PUT', body: JSON.stringify({ upiId }) });
  }

  async syncTransactionStatus(id: string, manual?: { received: boolean; reference?: string }) {
    return this.request(`/operator/payments/transactions/${id}/sync`, {
      method: 'POST',
      body: JSON.stringify(manual || {}),
    });
  }

  async getBranchRevenueReport() {
    return this.request('/operator/payments/reports/branch-revenue');
  }

  // ==========================================
  // NETWORK INVENTORY & WAREHOUSE SPARE STOCK
  // ==========================================
  async getWarehouseStock(params: any = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/operator/inventory/warehouse?${query}`);
  }

  async stockInWarehouse(payload: any) {
    return this.request('/operator/inventory/warehouse/stock-in', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async stockOutWarehouse(id: string, payload: any) {
    return this.request(`/operator/inventory/warehouse/${id}/stock-out`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getLowStockAlerts() {
    return this.request('/operator/inventory/warehouse/low-stock-alerts');
  }

  async getExpiringWarranties(days = 60) {
    return this.request(`/operator/inventory/warehouse/expiring-warranties?days=${days}`);
  }

  async getVendors() {
    return this.request('/operator/inventory/vendors');
  }

  async createVendor(payload: any) {
    return this.request('/operator/inventory/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // ==========================================
  // EXECUTIVE ANALYTICS & OPERATIONAL REPORTS
  // ==========================================
  async getRevenueAnalytics() {
    return this.request('/operator/analytics/revenue');
  }

  async getChurnAnalytics() {
    return this.request('/operator/analytics/churn');
  }

  async getAreaComplaintsAnalytics() {
    return this.request('/operator/analytics/area-complaints');
  }

  async getTechnicianMttrAnalytics() {
    return this.request('/operator/analytics/technician-mttr');
  }

  // ==========================================
  // CUSTOMER PORTAL SELF-SERVICE BILLING & CHECKOUT
  // ==========================================
  async getCustomerPaymentGateways() {
    return this.request('/customer/gateways');
  }

  async initiateCustomerPayment(payload: { gateway: string; invoiceId?: string; changePlanId?: string }) {
    return this.request('/customer/pay/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async submitPaymentReference(payload: { transactionId: string; reference: string }) {
    return this.request('/customer/pay/submit-reference', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getCustomerInvoices(customerId?: string) {
    if (customerId) {
      return this.request(`/operator/billing/invoices/customer/${customerId}`);
    }
    return this.request('/customer/invoices');
  }

  // ==========================================
  // WHATSAPP SELF-SERVICE BOT, LIVE CHAT & LEADS
  // ==========================================
  async sendInboundWhatsAppMessage(fromPhone: string, messageText: string, senderName?: string) {
    return this.request('/operator/whatsapp/inbound', {
      method: 'POST',
      body: JSON.stringify({ fromPhone, messageText, senderName }),
    });
  }

  async getWhatsAppConversations() {
    return this.request('/operator/whatsapp/conversations');
  }

  async getWhatsAppChatHistory(phone: string) {
    return this.request(`/operator/whatsapp/conversations/${encodeURIComponent(phone)}`);
  }

  async sendWhatsAppReply(phone: string, messageText: string) {
    return this.request(`/operator/whatsapp/conversations/${encodeURIComponent(phone)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ messageText }),
    });
  }

  async getWhatsAppLeads(status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request(`/operator/leads${qs}`);
  }

  async convertWhatsAppLead(leadId: string, payload: { planName: string; planPrice?: number }) {
    return this.request(`/operator/leads/${leadId}/convert`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // ==========================================
  // TR-069 TASK HISTORY, INFORMS & FIRMWARE
  // ==========================================
  async getTr069Tasks(params?: { status?: string; search?: string; page?: number; limit?: number }) {
    const q = new URLSearchParams();
    if (params?.status) q.append('status', params.status);
    if (params?.search) q.append('search', params.search);
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request(`/operator/tr069/tasks${qs}`);
  }

  async getTr069Informs(params?: { rpcMethod?: string; faultsOnly?: boolean; search?: string; limit?: number }) {
    const q = new URLSearchParams();
    if (params?.rpcMethod) q.append('rpcMethod', params.rpcMethod);
    if (params?.faultsOnly) q.append('faultsOnly', 'true');
    if (params?.search) q.append('search', params.search);
    if (params?.limit) q.append('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request(`/operator/tr069/informs${qs}`);
  }

  async getTr069CrossCheck(params?: { source?: string; search?: string }) {
    const q = new URLSearchParams();
    if (params?.source) q.append('source', params.source);
    if (params?.search) q.append('search', params.search);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request(`/operator/tr069/cross-check${qs}`);
  }

  async getCustomerHealthCheck(customerId: string) {
    return this.request(`/operator/customers/${customerId}/health-check`);
  }

  async getFirmwares(params?: { vendor?: string; modelName?: string }) {
    const q = new URLSearchParams();
    if (params?.vendor) q.append('vendor', params.vendor);
    if (params?.modelName) q.append('modelName', params.modelName);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.request(`/operator/firmware${qs}`);
  }

  async uploadFirmwareFile(file: File) {
    return this.request('/operator/firmware/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    });
  }

  async registerFirmware(payload: any) {
    return this.request('/operator/firmware/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async deployFirmware(deviceId: string, firmwareId: string) {
    return this.request('/operator/firmware/deploy', {
      method: 'POST',
      body: JSON.stringify({ deviceId, firmwareId }),
    });
  }

  // Strictly Read-Only SNMP & OLT/Switch NMS Endpoints
  async getSnmpOlts() {
    return this.request('/snmp/olts');
  }

  async getSnmpTargets() {
    return this.request('/snmp/targets');
  }

  async createSnmpTarget(payload: any) {
    return this.request('/snmp/targets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async testSnmpConnection(payload: any) {
    return this.request('/snmp/targets/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateSnmpTarget(id: string, payload: any) {
    return this.request(`/snmp/targets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async updateSnmpPortRoles(id: string, portRoleOverrides: Record<string, 'uplink' | 'downlink'>) {
    return this.request(`/snmp/targets/${id}/port-roles`, {
      method: 'PUT',
      body: JSON.stringify({ portRoleOverrides }),
    });
  }

  async deleteSnmpTarget(id: string) {
    return this.request(`/snmp/targets/${id}`, {
      method: 'DELETE',
    });
  }

  async pollSnmpTarget(id: string) {
    return this.request(`/snmp/targets/${id}/poll`, {
      method: 'POST',
    });
  }

  async pollSnmpLiveTraffic(id: string) {
    return this.request(`/snmp/targets/${id}/live-traffic`, {
      method: 'POST',
    });
  }

  async probeSnmpOid(id: string, oid = '1.3.6.1.4.1.37950', limit = 120) {
    return this.request(`/snmp/targets/${id}/oid-walk?oid=${encodeURIComponent(oid)}&limit=${limit}`);
  }

  async discoverSnmpOlt(id: string) {
    return this.request(`/snmp/targets/${id}/discover`);
  }

  async getSnmpOnuFleet(id: string) {
    return this.request(`/snmp/targets/${id}/onu-fleet`);
  }

  async getSnmpAgentScript(id: string) {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    return this.request(`/snmp/targets/${id}/agent-script?baseUrl=${encodeURIComponent(baseUrl)}`);
  }

  async getSnmpAlarms(params?: { acknowledged?: boolean; targetId?: string }) {
    const qs = new URLSearchParams();
    if (params?.acknowledged !== undefined) qs.set('acknowledged', String(params.acknowledged));
    if (params?.targetId) qs.set('targetId', params.targetId);
    const query = qs.toString();
    return this.request(`/snmp/alarms${query ? `?${query}` : ''}`);
  }

  async acknowledgeSnmpAlarm(alarmId: string) {
    return this.request(`/snmp/alarms/${alarmId}/acknowledge`, {
      method: 'POST',
    });
  }

  async getSnmpFiberOutages() {
    return this.request('/snmp/fiber-outages');
  }

  // =========================================================================
  // NOC Monitoring APIs (/api/v1/operator/noc/* & /api/v1/noc/*)
  // =========================================================================

  async getNocDashboard(targetId?: string) {
    const qs = targetId ? `?targetId=${encodeURIComponent(targetId)}` : '';
    return this.request(`/operator/noc/dashboard${qs}`);
  }

  async getNocOlts() {
    return this.request('/operator/noc/olts');
  }

  async createNocOlt(payload: any) {
    return this.request('/operator/noc/olts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateNocOlt(id: string, payload: any) {
    return this.request(`/operator/noc/olts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteNocOlt(id: string) {
    return this.request(`/operator/noc/olts/${id}`, {
      method: 'DELETE',
    });
  }

  async toggleNocOlt(id: string) {
    return this.request(`/operator/noc/olts/${id}/toggle`, {
      method: 'POST',
    });
  }

  async testNocSsh(id: string, payload?: { sshPort?: number; sshUsername?: string; sshPassword?: string; sshEnablePassword?: string; vendor?: string }) {
    return this.request(`/operator/noc/olts/${id}/test-ssh`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  }

  async pollNocOlt(id: string) {
    return this.request(`/operator/noc/olts/${id}/poll`, {
      method: 'POST',
    });
  }

  async testNocSnmp(id: string) {
    return this.request(`/operator/noc/olts/${id}/test-snmp`, {
      method: 'POST',
    });
  }

  async discoverNocOlt(id: string) {
    return this.request(`/operator/noc/olts/${id}/discover`);
  }

  async getNocPons(targetId?: string) {
    const qs = targetId ? `?targetId=${encodeURIComponent(targetId)}` : '';
    return this.request(`/operator/noc/pons${qs}`);
  }

  async getNocOnts(params?: {
    targetId?: string;
    ponPort?: string;
    status?: string;
    signal?: string;
    unmatchedOnly?: boolean;
    q?: string;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.targetId) qs.set('targetId', params.targetId);
    if (params?.ponPort) qs.set('ponPort', params.ponPort);
    if (params?.status) qs.set('status', params.status);
    if (params?.signal) qs.set('signal', params.signal);
    if (params?.unmatchedOnly) qs.set('unmatchedOnly', 'true');
    if (params?.q) qs.set('q', params.q);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return this.request(`/operator/noc/onts${query ? `?${query}` : ''}`);
  }

  async getNocOntDetail(targetId: string, ponPort: string, onuIndex: number, range = '24h') {
    return this.request(
      `/operator/noc/onts/${encodeURIComponent(targetId)}/${encodeURIComponent(ponPort)}/${encodeURIComponent(String(onuIndex))}?range=${encodeURIComponent(range)}`
    );
  }

  async getNocAlerts(params?: { acknowledged?: boolean; severity?: string; targetId?: string }) {
    const qs = new URLSearchParams();
    if (params?.acknowledged !== undefined) qs.set('acknowledged', String(params.acknowledged));
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.targetId) qs.set('targetId', params.targetId);
    const query = qs.toString();
    return this.request(`/operator/noc/alerts${query ? `?${query}` : ''}`);
  }

  async acknowledgeNocAlert(alarmId: string) {
    return this.request(`/operator/noc/alerts/${alarmId}/acknowledge`, {
      method: 'POST',
    });
  }

  async getNocThresholds() {
    return this.request('/operator/noc/thresholds');
  }

  async saveNocThresholds(payload: any) {
    return this.request('/operator/noc/thresholds', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async getNocVendors() {
    return this.request('/operator/noc/vendors');
  }

  async createNocVendor(payload: any) {
    return this.request('/operator/noc/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getNocScheduler() {
    return this.request('/operator/noc/scheduler');
  }

  async saveNocScheduler(payload: any) {
    return this.request('/operator/noc/scheduler', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async getNocCollectionLogs(params?: { targetId?: string; status?: string }) {
    const qs = new URLSearchParams();
    if (params?.targetId) qs.set('targetId', params.targetId);
    if (params?.status) qs.set('status', params.status);
    const query = qs.toString();
    return this.request(`/operator/noc/collection-logs${query ? `?${query}` : ''}`);
  }

  async getNocHistory(params?: { targetId?: string; range?: string; ponPort?: string }) {
    const qs = new URLSearchParams();
    if (params?.targetId) qs.set('targetId', params.targetId);
    if (params?.range) qs.set('range', params.range);
    if (params?.ponPort) qs.set('ponPort', params.ponPort);
    const query = qs.toString();
    return this.request(`/operator/noc/history${query ? `?${query}` : ''}`);
  }

  async downloadNocExcel(params: {
    reportType?: string;
    targetId?: string;
    ponPort?: string;
    status?: string;
    signal?: string;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<{ success: boolean; filename?: string; error?: string }> {
    const qs = new URLSearchParams();
    if (params.reportType) qs.set('reportType', params.reportType);
    if (params.targetId) qs.set('targetId', params.targetId);
    if (params.ponPort) qs.set('ponPort', params.ponPort);
    if (params.status) qs.set('status', params.status);
    if (params.signal) qs.set('signal', params.signal);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);

    const headers: Record<string, string> = {};
    if (this.tenantSlug) headers['x-tenant-slug'] = this.tenantSlug;
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    try {
      const response = await fetch(`${API_BASE}/operator/noc/export/excel?${qs.toString()}`, {
        method: 'GET',
        headers,
      });
      if (!response.ok) {
        let message = `Export failed (${response.status})`;
        try {
          const errJson = await response.json();
          if (errJson?.error) message = errJson.error;
        } catch {
          // ignore
        }
        return { success: false, error: message };
      }

      const blob = await response.blob();
      const cd = response.headers.get('content-disposition') || '';
      const match = cd.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `NOC_Report_${params.reportType || 'complete'}.xlsx`;

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      return { success: true, filename };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Excel export failed' };
    }
  }
}

export const api = new ApiService();

