export interface UserProps {
  id: string;
  identifier: string;
  createdAt: Date;
}

export class User {
  readonly id: string;
  readonly identifier: string;
  readonly createdAt: Date;

  constructor(props: UserProps) {
    this.id = props.id;
    this.identifier = props.identifier;
    this.createdAt = props.createdAt;
  }
}
