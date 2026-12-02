import NextAuth from 'next-auth'
import { authOptions } from '@/lib/learn/auth'

export default NextAuth(authOptions)
