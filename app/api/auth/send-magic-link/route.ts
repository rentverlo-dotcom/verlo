import type {NextRequest} from 'next/server'
import {POST as requestAccess} from '../request-registered-access/route'
export const runtime='nodejs'
export const dynamic='force-dynamic'
// Historical intake client. Ignore untrusted role/profile metadata.
export async function POST(req:NextRequest){return requestAccess(req)}
