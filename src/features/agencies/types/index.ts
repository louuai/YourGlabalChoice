export type AgencyStatus = 'pending' | 'active' | 'suspended';

export type Agency = {
  id: string;
  name: string;
  legalName: string;
  country: string;
  contactEmail: string;
  contactPhone: string;
  status: AgencyStatus;
  commissionRate: number;
  contractSignedAt: string | null;
  createdAt: string;
};
