import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Ticket } from '../src/models/Ticket.js';
import { TechnicianJob } from '../src/models/TechnicianJob.js';

describe('Complaint from the customer to the technician and back', () => {
  const T: Record<string, string> = {}; let techId: string; let otherTech: string;
  const as = (who: string) => ({ Authorization: `Bearer ${T[who]}` });
  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Customer, Ticket, TechnicianJob].map((m: any) => m.deleteMany({})));
    const make = async (slug: string, n: number) => {
      const tenant = await Tenant.create({ name: slug, slug, subdomain: `${slug}.isp.test`, operatorKey: `key-${slug}`, status: 'active', owner: { name: 'O', email: `${slug}@o.test`, phone: `+9198111111${n}0` } } as any);
      const user = async (role: string, k: number) => {
        const u = await User.create({ tenantId: tenant._id, email: `${role}@${slug}.test`, phone: `+9198222222${n}${k}`, fullName: role, role, status: 'active' } as any);
        T[`${slug}:${role}`] = generateToken({ userId: String(u._id), email: u.email, role: role as any, tenantId: String(tenant._id), permissions: [] });
        return u;
      };
      await user('operator_admin', 1);
      await user('accountant', 4);
      const tech = await user('technician', 2);
      const cu = await user('customer', 3);
      const c = await Customer.create({
        tenantId: tenant._id, accountNumber: `C-${n}`, serviceId: `S-${n}`, fullName: 'Cust', phone: cu.phone, email: cu.email, userId: cu._id,
        address: { street: '1 Main', area: 'Kukatpally', city: 'Hyd', state: 'TS', zipCode: '500001' }, servicePlan: { name: 'B', downloadSpeedMbps: 1, uploadSpeedMbps: 1, monthlyFee: 5, renewalDate: new Date() },
      } as any);
      await User.updateOne({ _id: cu._id }, { customerId: c._id } as any, { strict: false });
      return String(tech._id);
    };
    techId = await make('one', 1); otherTech = await make('two', 2);
  });

  it('goes all the way round and keeps staff notes from the customer', async () => {
    const api = request(app);
    expect((await api.post('/api/v1/customer/tickets').set(as('one:customer')).send({ subject: ' ' })).status).toBe(400);
    const made = await api.post('/api/v1/customer/tickets').set(as('one:customer')).send({ subject: 'No internet since morning', category: 'NO_INTERNET' });
    expect(made.status).toBe(201);
    const list = await api.get('/api/v1/operator/tickets').set(as('one:operator_admin'));
    const id = list.body.tickets[0]._id;
    expect(list.body.tickets[0].priority).toBe('high');

    // another company, or a role that has no business here, cannot touch it
    expect((await api.patch(`/api/v1/operator/tickets/${id}`).set(as('two:operator_admin')).send({ status: 'closed' })).status).toBe(404);
    expect((await api.patch(`/api/v1/operator/tickets/${id}`).set(as('one:accountant')).send({ status: 'closed' })).status).toBe(403);

    await api.patch(`/api/v1/operator/tickets/${id}`).set(as('one:operator_admin')).send({ message: 'customer pays late', staffOnly: true });
    await api.patch(`/api/v1/operator/tickets/${id}`).set(as('one:operator_admin')).send({ message: 'We are coming today' });
    const seen = JSON.stringify((await api.get('/api/v1/customer/tickets').set(as('one:customer'))).body);
    expect(seen).toContain('We are coming today');
    expect(seen).not.toContain('pays late');
    expect(seen).not.toContain('operator_admin@');

    expect((await api.post(`/api/v1/operator/tickets/${id}/job`).set(as('one:operator_admin')).send({ technicianUserId: otherTech })).status).toBe(400);
    const sent = await api.post(`/api/v1/operator/tickets/${id}/job`).set(as('one:operator_admin')).send({ technicianUserId: techId });
    expect(sent.status).toBe(201);
    expect(sent.body.job.location.address).toContain('Kukatpally');
    expect((await api.post(`/api/v1/operator/tickets/${id}/job`).set(as('one:operator_admin')).send({ technicianUserId: techId })).status).toBe(409);
    expect((await api.get('/api/v1/operator/technician-jobs').set(as('one:operator_admin'))).body.jobs).toHaveLength(1);
    expect((await api.get('/api/v1/operator/technician-jobs').set(as('two:operator_admin'))).body.jobs).toHaveLength(0);

    const done = await api.post(`/api/v1/technician/jobs/${sent.body.job._id}/complete`).set(as('one:technician')).send({ technicianNotes: 'Connector cleaned' });
    expect(done.status).toBe(200);
    expect(await Ticket.findById(id).lean()).toMatchObject({ status: 'resolved', resolutionNotes: 'Connector cleaned' });
  });
});
