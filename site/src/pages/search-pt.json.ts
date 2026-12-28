import type { APIRoute } from 'astro';
import { entries } from '../search';

export const GET: APIRoute = async () => new Response(JSON.stringify(await entries('pt')));
