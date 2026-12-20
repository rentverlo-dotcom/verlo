import type {NextRequest} from 'next/server'
import {POST as requestAccess} from '../request-registered-access/route'
export const runtime='nodejs'
export const dynamic='force-dynamic'
// Compatibility for historical clients. Identical validation and send result.
export async function POST(req:NextRequest){return requestAccess(req)}
