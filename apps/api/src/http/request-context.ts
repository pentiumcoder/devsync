/** Typed storage for facts that middleware works out about a request. */
export function createRequestContext<Value>(name: string) {
  const values = new WeakMap<object, Value>();
  return {
    set: (req: object, value: Value) => void values.set(req, value),
    get: (req: object): Value => {
      const value = values.get(req);
      if (value === undefined) throw new Error(`${name} was read before its middleware ran`);
      return value;
    },
  };
}
