import { createContext, useContext } from "react";

export const ExpertQualificationContext = createContext({
  loading: true,
  refresh() {},
});

export function useExpertQualification() {
  return useContext(ExpertQualificationContext);
}
