#!/bin/bash
# Install Engineering Intelligence Hub agents to various AI coding tools
# Compatible with the agency-agents framework

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "Engineering Intelligence Hub - Agent Installer"
echo "=============================================="
echo ""

# Detect installed tools
detect_tools() {
  local tools=()
  
  # Check for OpenCode
  if command -v opencode &> /dev/null; then
    tools+=("opencode")
    echo -e "${GREEN}✓${NC} OpenCode detected"
  fi
  
  # Check for Claude Code
  if command -v claude &> /dev/null; then
    tools+=("claude-code")
    echo -e "${GREEN}✓${NC} Claude Code detected"
  fi
  
  # Check for Cursor
  if [ -d "$HOME/.cursor" ] || [ -d "$PROJECT_ROOT/.cursor" ]; then
    tools+=("cursor")
    echo -e "${GREEN}✓${NC} Cursor detected"
  fi
  
  echo ""
  echo "${tools[@]}"
}

# Install agents to OpenCode
install_opencode() {
  echo -e "${YELLOW}Installing agents to OpenCode...${NC}"
  
  local agent_dir="$HOME/.config/opencode/agents"
  mkdir -p "$agent_dir"
  
  # Copy agent files
  local agents=(
    "rag-pipeline-engineer.md"
    "knowledge-graph-engineer.md"
    "incident-response-commander.md"
    "codebase-onboarding-engineer.md"
  )
  
  for agent in "${agents[@]}"; do
    if [ -f "$SCRIPT_DIR/../src/agents/$agent" ]; then
      cp "$SCRIPT_DIR/../src/agents/$agent" "$agent_dir/"
      echo "  - Installed $agent"
    fi
  done
  
  echo -e "${GREEN}✓ OpenCode agents installed${NC}"
}

# Install agents to Claude Code
install_claude_code() {
  echo -e "${YELLOW}Installing agents to Claude Code...${NC}"
  
  local agent_dir="$HOME/.claude/agents"
  mkdir -p "$agent_dir"
  
  cp "$SCRIPT_DIR/../src/agents/"*.md "$agent_dir/" 2>/dev/null || true
  
  echo -e "${GREEN}✓ Claude Code agents installed${NC}"
}

# Install agents to Cursor
install_cursor() {
  echo -e "${YELLOW}Installing rules to Cursor...${NC}"
  
  local rules_dir="${PROJECT_ROOT}/.cursor/rules"
  mkdir -p "$rules_dir"
  
  # Copy as .mdc files for Cursor rules format
  for agent in "$SCRIPT_DIR/../src/agents/"*.md; do
    local basename=$(basename "$agent" .md)
    cp "$agent" "$rules_dir/${basename}.mdc"
    echo "  - Created $basename.mdc"
  done
  
  echo -e "${GREEN}✓ Cursor rules installed${NC}"
}

# Main installation
main() {
  local installed=()
  
  if [ -f "$1" ]; then
    # Target specific tool
    case "$1" in
      "opencode") install_opencode; installed+=("opencode") ;;
      "claude-code") install_claude_code; installed+=("claude-code") ;;
      "cursor") install_cursor; installed+=("cursor") ;;
      *)
        echo "Unknown tool: $1"
        echo "Supported: opencode, claude-code, cursor"
        exit 1
        ;;
    esac
  else
    # Install to all detected tools
    local tools=($(detect_tools))
    
    for tool in "${tools[@]}"; do
      case "$tool" in
        "opencode") install_opencode; installed+=("opencode") ;;
        "claude-code") install_claude_code; installed+=("claude-code") ;;
        "cursor") install_cursor; installed+=("cursor") ;;
      esac
    done
  fi
  
  echo ""
  echo "Installation complete for: ${installed[*]}"
  echo ""
  echo "Available agents:"
  echo "  - rag-pipeline-engineer"
  echo "  - knowledge-graph-engineer"
  echo "  - incident-response-commander"
  echo "  - codebase-onboarding-engineer"
  echo ""
  echo "Activate an agent with:"
  echo "  opencode --agent rag-pipeline-engineer"
  echo "  claude 'activate RAG Pipeline Engineer mode'"
}

# Run main function
main "$@"