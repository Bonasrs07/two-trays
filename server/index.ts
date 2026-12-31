import type { Env } from './sync';
import { answer } from './sync';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await answer(request, env);
    } catch (error) {
      console.error(error);
      return Response.json({ error: 'The server could not answer' }, { status: 500 });
    }
  },
};
