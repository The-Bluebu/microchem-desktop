export function fault7(at: number, again?: number): (op: string) => void {
  if (!Number.isInteger(at) || at < 1) {
    throw new RangeError("fault7: at must be a positive integer");
  }
  if (again !== undefined && (!Number.isInteger(again) || again < 1)) {
    throw new RangeError("fault7: again must be a positive integer when provided");
  }
  let call = 0;
  return (op: string): void => {
    call += 1;
    if (call === at || call === again) {
      throw new Error(`fault7: injected fault for operation "${op}" on call ${call}`);
    }
  };
}
