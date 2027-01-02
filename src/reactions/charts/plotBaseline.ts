import {createContext,type RefObject} from 'react'
// Keep the last accepted edit across timeline and solver remounts.
export const PlotBaseline=createContext<RefObject<string|undefined>|null>(null)

