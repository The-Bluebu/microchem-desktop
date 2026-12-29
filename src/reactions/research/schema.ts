import { z } from 'zod'

export const EvidenceCitationSchema = z.strictObject({
  url: z.url({ protocol: /^https$/ }).max(1024),
  title: z.string().min(1).max(1024),
  provider: z.enum(['MOE', 'JSEEA', 'PEP', 'CNTERM', 'PubChem', 'COD', 'NIST', 'IUPAC', 'RSC', 'PhET', 'OpenStax']),
  identifier: z.string().min(1).max(160).optional(),
  retrievedAt: z.iso.datetime(),
  text: z.string().max(8000),
  kind: z.enum(['record', 'source', 'search-result']),
})

export const PubChemLookupSchema = z.strictObject({
  citation: EvidenceCitationSchema,
  compound: z.strictObject({
    cid: z.number().int().min(1).max(999_999_999),
    formula: z.string().min(1).max(100),
    inchiKey: z.string().regex(/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/),
    smiles: z.string().max(500),
    iupacName: z.string().max(300),
  }),
})

export const AuthorityReadSchema = z.strictObject({ citation: EvidenceCitationSchema })
export const SearchResultsSchema = z.strictObject({ citations: z.array(EvidenceCitationSchema).max(10) })
export type EvidenceCitation = z.infer<typeof EvidenceCitationSchema>
export type PubChemLookup = z.infer<typeof PubChemLookupSchema>
export type AuthorityRead = z.infer<typeof AuthorityReadSchema>
export type SearchResults = z.infer<typeof SearchResultsSchema>
