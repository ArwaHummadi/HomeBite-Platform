// A bad Test Lab request that is not a platform rule (for example "this order has no driver yet").
// The route wrapper answers { ok:false, error:<code>, detail } with the given status, and the lab
// console prints it. Service rules keep throwing ServiceError, exactly as for the app.
export class LabError extends Error {
  constructor(
    public readonly code: string,
    public readonly status = 400,
    public readonly detail?: Record<string, unknown>,
  ) {
    super(code);
    this.name = "LabError";
  }
}
