import { getComposition } from "../../../../server/composition";
import { publicSignUpRefusal } from "../../../../server/sign-up-gate";

/**
 * Better Auth owns every authentication route beneath this path. It
 * authenticates only: whether the person is an operator, and holds a second
 * factor, is decided by `src/server/viewer.ts` on every request after this one
 * (ADR 0070). Sign-up is the one route it does not serve.
 *
 * The handler is resolved per request, so building the application needs no
 * database and no secret.
 */
const handler = async (request: Request): Promise<Response> => {
  const refusal = publicSignUpRefusal(request);
  if (refusal) return refusal;
  return getComposition().auth.handler(request);
};

export { handler as GET, handler as POST };
