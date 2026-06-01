export interface OpenAiModel {
  id: string;
  object: "model";
  created: number;
  owned_by: string;
}

export interface OpenAiModelsResponse {
  object: "list";
  data: OpenAiModel[];
}
