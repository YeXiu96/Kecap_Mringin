export interface Mission {
  id: string;
  user_id: string;
  title: string;
  reward_points: number;
  status: 'pending' | 'completed';
  created_at: string;
}

export interface UserMetadata {
  callsign?: string;
  role?: string;
}
