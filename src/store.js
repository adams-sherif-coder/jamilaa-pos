import { configureStore, createSlice } from '@reduxjs/toolkit'
import { createApi } from '@reduxjs/toolkit/query/react'
import { api, onTransport } from './lib/api'
const session = createSlice({
  name: 'session',
  initialState: {
    user: null,
    network: 'checking',
    lastSuccess: null,
    expired: false,
    shiftId: null,
    deviceId: null,
    notice: null,
  },
  reducers: { patch: (s, a) => Object.assign(s, a.payload) },
})
export const { patch } = session.actions
export const server = createApi({
  reducerPath: 'server',
  baseQuery: async ({ path }, { signal }) => {
    try {
      return { data: await api(path, { signal }) }
    } catch (e) {
      return { error: { message: e.message, status: e.status } }
    }
  },
  tagTypes: ['Shift', 'Holds'],
  endpoints: (b) => ({
    shift: b.query({ query: (id) => ({ path: `/pos/shifts/${id}` }), providesTags: ['Shift'] }),
    holds: b.query({
      query: (page = 1) => ({ path: `/pos/holds?page=${page}` }),
      providesTags: ['Holds'],
    }),
  }),
})
export const store = configureStore({
  reducer: { session: session.reducer, [server.reducerPath]: server.reducer },
  middleware: (g) => g().concat(server.middleware),
})
onTransport((update) => store.dispatch(patch(update)))
export const invalidate = () => store.dispatch(server.util.invalidateTags(['Shift', 'Holds']))
