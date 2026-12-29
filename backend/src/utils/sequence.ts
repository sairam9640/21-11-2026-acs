import { Schema, model } from 'mongoose';

const CounterSchema = new Schema({ _id: String, value: { type: Number, default: 0 } });
const Counter = model<any>('Counter', CounterSchema);

/**
 * The next number for one ISP, for example CUST-000123. Counted by the database, so two people
 * saving at the same moment never get the same number. `taken` skips numbers that older versions
 * picked at random.
 */
export const nextNumber = async (
  tenantId: unknown,
  prefix: string,
  taken?: (value: string) => Promise<unknown>
): Promise<string> => {
  for (;;) {
    let counter: any;
    try {
      counter = await Counter.findOneAndUpdate(
        { _id: `${prefix}:${String(tenantId)}` },
        { $inc: { value: 1 } },
        { upsert: true, new: true }
      );
    } catch (error: any) {
      // Two people used it for the very first time together; the counter exists now
      if (error?.code === 11000) continue;
      throw error;
    }
    const value = `${prefix}-${String(counter.value).padStart(6, '0')}`;
    if (!taken || !(await taken(value))) return value;
  }
};
