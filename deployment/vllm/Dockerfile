# Cloud-Agnostic vLLM Inference Container Template for INK-LM (Phase F Ready)
# Works identically on any GPU cloud (RunPod, Modal, GCP Cloud Run GPU, AWS, Lambda, or On-Prem).
# NOT deployed or billed until Phase A–D empirical benchmarks approve the winning foundation model.

FROM vllm/vllm-openai:v0.8.5

ENV INK_LM_MODEL="Qwen/Qwen3-14B" \
    INK_LM_QUANTIZATION="fp8" \
    INK_LM_MAX_MODEL_LEN="16384" \
    INK_LM_GPU_MEMORY_UTILIZATION="0.90" \
    PORT="8000"

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
  CMD curl -f http://localhost:${PORT}/health || exit 1

ENTRYPOINT ["/bin/sh", "-c", "python3 -m vllm.entrypoints.openai.api_server --host 0.0.0.0 --port ${PORT} --model ${INK_LM_MODEL} --quantization ${INK_LM_QUANTIZATION} --max-model-len ${INK_LM_MAX_MODEL_LEN} --gpu-memory-utilization ${INK_LM_GPU_MEMORY_UTILIZATION} --enable-prefix-caching --enable-chunked-prefill"]
